import { Suspense, useLayoutEffect, useMemo, useRef } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import { Box3, MathUtils, Matrix4, Vector3 } from 'three'

const MODEL_URL = `${import.meta.env.BASE_URL}models/huis.glb`

function partRules(name) {
  const n = name.toLowerCase()
  if (n.includes('frame')) return { amount: 0.06, bias: [0, 0.03, 0] }
  if (n.includes('vloer')) return { amount: 0.75, bias: [0, -1.4, 0] }
  if (n.includes('dak')) return { amount: 1.5, bias: [0, 1.75, 0] }
  if (n.includes('voorkant')) return { amount: 1.35, bias: [1.2, 0.1, 0] }
  if (n.includes('achterkant')) return { amount: 1.35, bias: [-1.2, 0.1, 0] }
  if (n.includes('boven')) return { amount: 1.15, bias: [0, 0.7, 0] }
  if (n.includes('beneden')) return { amount: 1.1, bias: [0, -0.4, 0] }
  if (n.includes('verticaal')) return { amount: 1.2, bias: [0, 0.1, 1.1] }
  return { amount: 1.1, bias: [0, 0.2, 0] }
}

function smoothstep(t) {
  const x = MathUtils.clamp(t, 0, 1)
  return x * x * (3 - 2 * x)
}

function explodeAmount(progress) {
  if (progress <= 1) return smoothstep(progress)
  // 1 → ~1.55: fold back together before the turn finishes
  return 1 - smoothstep((progress - 1) / 0.55)
}

function turnAmount(progress) {
  if (progress <= 1.35) return 0
  return smoothstep((progress - 1.35) / 0.65)
}

function HouseModel({ progressRef }) {
  const { scene: source } = useGLTF(MODEL_URL)
  const scene = useMemo(() => source.clone(true), [source])
  const pivot = useRef(null)
  const group = useRef(null)
  const parts = useRef([])
  const camera = useThree((state) => state.camera)
  const framed = useRef(false)
  const camHome = useRef(new Vector3())
  const camExploded = useRef(new Vector3())
  const camBack = useRef(new Vector3())
  const lookTarget = useRef(new Vector3())
  const temp = useRef(new Vector3())
  const parentInverse = useRef(new Matrix4())
  const lastPageTime = useRef(0)
  const idleSpin = useRef(0)

  useLayoutEffect(() => {
    const root = group.current
    if (!root) return

    root.rotation.set(-Math.PI / 2, 0, 0)
    root.position.set(0, 0, 0)
    root.updateMatrixWorld(true)

    const box = new Box3().setFromObject(root)
    const center = box.getCenter(new Vector3())
    root.position.set(-center.x, -box.min.y, -center.z)
    root.updateMatrixWorld(true)

    const model = root.children[0]
    const fitted = new Box3().setFromObject(root)
    const fitCenter = fitted.getCenter(new Vector3())
    const fitSize = fitted.getSize(new Vector3())
    lookTarget.current.copy(fitCenter)

    const scale = Math.max(fitSize.x, fitSize.y, fitSize.z)
    const entries = []

    model.children.forEach((child) => {
      const worldPos = new Vector3()
      child.getWorldPosition(worldPos)

      const partBox = new Box3().setFromObject(child)
      const partCenter = partBox.getCenter(new Vector3())
      const direction = partCenter.clone().sub(fitCenter)
      if (direction.lengthSq() < 0.0001) direction.set(0, 1, 0)
      direction.normalize()

      const rules = partRules(child.name)
      const bias = new Vector3(...rules.bias)
      if (bias.lengthSq() > 0) direction.add(bias).normalize()

      parentInverse.current.copy(child.parent.matrixWorld).invert()
      const localDirection = direction.clone().transformDirection(parentInverse.current)

      entries.push({
        object: child,
        localOrigin: child.position.clone(),
        localDirection,
        amount: rules.amount * scale * 0.32,
      })
    })
    parts.current = entries

    if (!framed.current) {
      framed.current = true
      const radius = scale * 0.72
      const distance = radius / Math.tan((camera.fov * Math.PI) / 360)
      camHome.current.set(
        fitCenter.x + distance * 0.72,
        fitCenter.y + distance * 0.36,
        fitCenter.z + distance * 0.88,
      )
      camExploded.current.set(
        fitCenter.x + distance * 1.1,
        fitCenter.y + distance * 0.6,
        fitCenter.z + distance * 1.2,
      )
      camBack.current.set(
        fitCenter.x + distance * 0.72,
        fitCenter.y + distance * 0.36,
        fitCenter.z + distance * 0.88,
      )
      camera.near = Math.max(distance / 200, 0.01)
      camera.far = distance * 100
      camera.position.copy(camHome.current)
      camera.lookAt(lookTarget.current.x, lookTarget.current.y * 0.55, lookTarget.current.z)
      camera.updateProjectionMatrix()
    }
  }, [scene, camera])

  useFrame((_, delta) => {
    const t = progressRef.current
    const explode = explodeAmount(t)
    const turn = turnAmount(t)

    parts.current.forEach((part) => {
      temp.current
        .copy(part.localOrigin)
        .addScaledVector(part.localDirection, part.amount * explode)
      part.object.position.copy(temp.current)
    })

    const onLastPage = t >= 1.98
    if (onLastPage) {
      lastPageTime.current += delta
      const wait = 1
      if (lastPageTime.current > wait) {
        const fade = Math.min(1, (lastPageTime.current - wait) / 4)
        const eased = fade * fade * (3 - 2 * fade)
        idleSpin.current += delta * 0.07 * eased
      }
    } else {
      lastPageTime.current = 0
      idleSpin.current = MathUtils.damp(idleSpin.current, 0, 3.2, delta)
    }

    if (pivot.current) {
      pivot.current.rotation.y = Math.PI * turn + idleSpin.current
    }

    if (t <= 1) {
      camera.position.lerpVectors(camHome.current, camExploded.current, explode)
    } else {
      const fold = MathUtils.clamp((t - 1) / 0.55, 0, 1)
      camera.position.lerpVectors(camExploded.current, camBack.current, smoothstep(fold))
    }

    const lookY = MathUtils.lerp(
      lookTarget.current.y * 0.55,
      lookTarget.current.y * 0.72,
      explode,
    )
    camera.lookAt(lookTarget.current.x, lookY, lookTarget.current.z)
  })

  return (
    <group ref={pivot}>
      <group ref={group}>
        <primitive object={scene} />
      </group>
    </group>
  )
}

useGLTF.preload(MODEL_URL)

function HouseScene({ progressRef }) {
  return (
    <div className="house-scene">
      <Canvas
        camera={{ position: [8, 5, 9], fov: 35, near: 0.01, far: 5000 }}
        dpr={[1, 1.75]}
        gl={{ antialias: true, alpha: true }}
        style={{ background: 'transparent' }}
      >
        <ambientLight intensity={0.95} />
        <directionalLight position={[10, 16, 8]} intensity={1.15} />
        <directionalLight position={[-7, 6, -5]} intensity={0.35} />
        <Suspense fallback={null}>
          <HouseModel progressRef={progressRef} />
        </Suspense>
      </Canvas>
    </div>
  )
}

export default HouseScene
