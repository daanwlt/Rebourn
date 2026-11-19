import { Suspense, useLayoutEffect, useMemo, useRef } from 'react'
import { Canvas, useThree } from '@react-three/fiber'
import { ContactShadows, OrbitControls, useGLTF } from '@react-three/drei'
import { Box3, Color, Group, MeshStandardMaterial, Vector3 } from 'three'
import {
  HIDDEN_GROUPS,
  PART_DEFS,
  getPartDef,
  partIdFromGroupName,
} from './legoParts.js'

const MODEL_URL = '/models/lego-steentjes.glb'

function makeMaterial(hex) {
  return new MeshStandardMaterial({
    color: new Color(hex),
    roughness: 0.4,
    metalness: 0.04,
  })
}

function isCoreGroup(name) {
  return /base_frame|schuin_dak|treden_dak|puntdak/i.test(name)
}

function paintAssembly(root, partDef) {
  const panel = makeMaterial(partDef.panel)
  const core = makeMaterial(partDef.core)

  root.traverse((node) => {
    if (!node.isMesh) return
    const parentName = node.parent?.name || ''
    node.material = isCoreGroup(parentName) ? core : panel
    node.castShadow = true
    node.receiveShadow = true
  })
}

function paintShowcase(root) {
  const cache = new Map()

  root.traverse((node) => {
    if (!node.isMesh) return
    const parentName = node.parent?.name || ''
    const def = getPartDef(partIdFromGroupName(parentName)) || PART_DEFS[0]
    const key = `${def.id}-${isCoreGroup(parentName) ? 'core' : 'panel'}`
    if (!cache.has(key)) {
      cache.set(key, makeMaterial(isCoreGroup(parentName) ? def.core : def.panel))
    }
    node.material = cache.get(key)
    node.castShadow = true
    node.receiveShadow = true
  })
}

function stripHiddenGroups(root) {
  HIDDEN_GROUPS.forEach((name) => {
    const target = root.getObjectByName(name)
    if (target?.parent) target.parent.remove(target)
  })
}

function collectAssembly(sourceRoot, partDef) {
  const assembly = sourceRoot.clone(true)
  const keep = new Set(partDef.groups)
  ;[...assembly.children].forEach((child) => {
    if (!keep.has(child.name)) assembly.remove(child)
  })
  paintAssembly(assembly, partDef)
  return assembly
}

function orientAndGround(object) {
  object.position.set(0, 0, 0)
  object.rotation.set(-Math.PI / 2, 0, 0)
  object.updateMatrixWorld(true)

  const box = new Box3().setFromObject(object)
  const center = box.getCenter(new Vector3())
  object.position.set(-center.x, -box.min.y, -center.z)
  object.updateMatrixWorld(true)
}

function frameCamera(camera, controls, object) {
  const box = new Box3().setFromObject(object)
  const size = box.getSize(new Vector3())
  const center = box.getCenter(new Vector3())
  const radius = Math.max(size.x, size.y, size.z) * 0.65
  const distance = radius / Math.tan((camera.fov * Math.PI) / 360)

  camera.near = Math.max(distance / 200, 0.001)
  camera.far = Math.max(distance * 100, 20)
  camera.position.set(
    center.x + distance * 0.95,
    center.y + distance * 0.42,
    center.z + distance * 1.05,
  )
  camera.lookAt(center.x, center.y * 0.7, center.z)
  camera.updateProjectionMatrix()

  if (controls) {
    controls.target.set(center.x, center.y * 0.7, center.z)
    controls.minDistance = distance * 0.35
    controls.maxDistance = distance * 3.4
    controls.update()
  }
}

function LegoWorld({ placedParts }) {
  const { scene: source } = useGLTF(MODEL_URL)
  const rootRef = useRef(null)
  const camera = useThree((state) => state.camera)
  const controls = useThree((state) => state.controls)

  const content = useMemo(() => {
    const world = new Group()
    world.name = 'LegoWorld'

    const showcase = source.clone(true)
    stripHiddenGroups(showcase)
    paintShowcase(showcase)
    const showcasePivot = new Group()
    showcasePivot.add(showcase)
    orientAndGround(showcasePivot)
    world.add(showcasePivot)

    const showcaseBox = new Box3().setFromObject(showcasePivot)
    const showcaseSize = showcaseBox.getSize(new Vector3())
    let cursorX = showcaseBox.max.x + Math.max(showcaseSize.x * 0.85, 0.12)

    placedParts.forEach((item) => {
      const def = getPartDef(item.id)
      if (!def) return

      const assembly = collectAssembly(source, def)
      const pivot = new Group()
      pivot.add(assembly)
      orientAndGround(pivot)

      const partBox = new Box3().setFromObject(pivot)
      const partSize = partBox.getSize(new Vector3())
      const width = Math.max(partSize.x, 0.08)
      pivot.position.x += cursorX + width * 0.55
      cursorX += width + 0.1
      world.add(pivot)
    })

    return world
  }, [source, placedParts])

  useLayoutEffect(() => {
    const root = rootRef.current
    if (!root) return

    while (root.children.length) root.remove(root.children[0])
    root.add(content)
    frameCamera(camera, controls, content)
  }, [content, camera, controls])

  return <group ref={rootRef} />
}

useGLTF.preload(MODEL_URL)

function LegoScene({ placedParts = [] }) {
  return (
    <div className="lego-scene">
      <Canvas
        camera={{ position: [0.5, 0.3, 0.55], fov: 35, near: 0.001, far: 50 }}
        dpr={[1, 1.75]}
        gl={{ antialias: true, alpha: true }}
        style={{ background: 'transparent' }}
      >
        <hemisphereLight args={['#f7f2ea', '#537994', 0.6]} />
        <ambientLight intensity={0.5} />
        <directionalLight position={[2.5, 4, 2]} intensity={1.3} />
        <directionalLight position={[-2, 1.5, -1.5]} intensity={0.4} />
        <Suspense fallback={null}>
          <LegoWorld placedParts={placedParts} />
          <ContactShadows
            position={[0, 0.001, 0]}
            opacity={0.22}
            scale={2.4}
            blur={2.2}
            far={1}
            color="#0f110f"
          />
        </Suspense>
        <OrbitControls
          makeDefault
          enableDamping
          dampingFactor={0.08}
          rotateSpeed={0.7}
          zoomSpeed={0.85}
          panSpeed={0.6}
          maxPolarAngle={Math.PI * 0.49}
        />
      </Canvas>
    </div>
  )
}

export default LegoScene
