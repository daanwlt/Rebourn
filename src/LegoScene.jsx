import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useThree } from '@react-three/fiber'
import { ContactShadows, OrbitControls, useGLTF } from '@react-three/drei'
import {
  Box3,
  Color,
  Group,
  MeshStandardMaterial,
  MOUSE,
  Plane,
  Raycaster,
  Vector2,
  Vector3,
} from 'three'
import {
  PART_SIZE,
  getPartDef,
  findSnapPose,
  getNextShelfPosition,
  isInShelfZone,
} from './legoParts.js'

const MODEL_URL = `${import.meta.env.BASE_URL}models/lego-steentjes.glb`
const HIGHLIGHT = '#caa45c'

function makeMaterial(hex, emissive = '#000000', intensity = 0) {
  return new MeshStandardMaterial({
    color: new Color(hex),
    emissive: new Color(emissive),
    emissiveIntensity: intensity,
    roughness: 0.4,
    metalness: 0.04,
  })
}

function isCoreGroup(name) {
  return /base_frame|schuin_dak|treden_dak|puntdak/i.test(name)
}

function paintAssembly(root, partDef, highlighted) {
  const panel = makeMaterial(
    partDef.panel,
    highlighted ? HIGHLIGHT : '#000000',
    highlighted ? 0.4 : 0,
  )
  const core = makeMaterial(
    partDef.core,
    highlighted ? HIGHLIGHT : '#000000',
    highlighted ? 0.28 : 0,
  )

  root.traverse((node) => {
    if (!node.isMesh) return
    const parentName = node.parent?.name || ''
    node.material = isCoreGroup(parentName) ? core : panel
    node.castShadow = true
    node.receiveShadow = true
  })
}

function collectAssembly(sourceRoot, partDef) {
  const assembly = sourceRoot.clone(true)
  const keep = new Set(partDef.groups)
  ;[...assembly.children].forEach((child) => {
    if (!keep.has(child.name)) assembly.remove(child)
  })
  paintAssembly(assembly, partDef, false)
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

function PartMesh({ partId, highlighted }) {
  const { scene: source } = useGLTF(MODEL_URL)
  const def = getPartDef(partId)

  const content = useMemo(() => {
    if (!def) return null
    const pivot = new Group()
    pivot.add(collectAssembly(source, def))
    orientAndGround(pivot)
    return pivot
  }, [source, def])

  useEffect(() => {
    if (!content || !def) return
    paintAssembly(content, def, highlighted)
  }, [content, def, highlighted])

  if (!content) return null
  return <primitive object={content} />
}

function setOrbitEnabled(controlsRef, enabled) {
  const controls = controlsRef.current
  if (!controls) return
  // Alleen `enabled` togglen — enablePan/enableRotate niet uitzetten,
  // anders blijft alleen zoomen over nadat React `enabled` weer aanzet.
  controls.enabled = enabled
}

function DragController({
  parts,
  selectedKey,
  dragPose,
  onSelect,
  onDragStart,
  onDragMove,
  onDragEnd,
  controlsRef,
  onCameraLock,
  onHoverPart,
}) {
  const { camera, gl, scene } = useThree()

  const partsRef = useRef(parts)
  const selectedKeyRef = useRef(selectedKey)
  const dragPoseRef = useRef(dragPose)
  const callbacksRef = useRef({
    onSelect,
    onDragStart,
    onDragMove,
    onDragEnd,
    onCameraLock,
    onHoverPart,
  })
  const activeKey = useRef(null)
  const originPose = useRef(null)
  const moved = useRef(false)
  const planeY = useRef(0)
  const pointerId = useRef(null)
  const selectOnly = useRef(false)
  const hoveringRef = useRef(false)

  const raycaster = useMemo(() => new Raycaster(), [])
  const pointer = useMemo(() => new Vector2(), [])
  const plane = useMemo(() => new Plane(new Vector3(0, 1, 0), 0), [])
  const hit = useMemo(() => new Vector3(), [])

  useEffect(() => {
    partsRef.current = parts
  }, [parts])

  useEffect(() => {
    selectedKeyRef.current = selectedKey
  }, [selectedKey])

  useEffect(() => {
    dragPoseRef.current = dragPose
  }, [dragPose])

  useEffect(() => {
    callbacksRef.current = {
      onSelect,
      onDragStart,
      onDragMove,
      onDragEnd,
      onCameraLock,
      onHoverPart,
    }
  }, [onSelect, onDragStart, onDragMove, onDragEnd, onCameraLock, onHoverPart])

  useEffect(() => {
    const element = gl.domElement

    const project = (event, y) => {
      const rect = element.getBoundingClientRect()
      pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1
      pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1
      raycaster.setFromCamera(pointer, camera)
      plane.constant = -y
      return raycaster.ray.intersectPlane(plane, hit) ? hit.clone() : null
    }

    const previewPose = (key, x, z) => {
      const list = partsRef.current
      const current = list.find((part) => part.key === key)
      const origin = originPose.current
      if (!current || !origin) return null

      if (isInShelfZone(x, list)) {
        const shelf = getNextShelfPosition(list.filter((part) => part.key !== key))
        return { ...current, ...shelf }
      }

      // Tijdens slepen iets omhoog, zodat het voelt alsof je hem oppakt.
      const liftY = Math.max(origin.y, 0) + PART_SIZE.y * 0.35
      const free = {
        ...current,
        x,
        y: liftY,
        z,
        shelved: false,
      }

      const snap = findSnapPose(free, list)
      if (!snap) return free

      const pull = Math.hypot(x - origin.x, z - origin.z)
      const snapIsHome =
        Math.hypot(snap.x - origin.x, snap.y - origin.y, snap.z - origin.z) < 0.001

      // Eerst vrij kunnen wegbewegen; niet meteen terugsnappen naar de startplek.
      if (snapIsHome && pull < PART_SIZE.x * 0.75) return free

      return { ...current, ...snap }
    }

    const commitPose = (key, x, z, preferY) => {
      const list = partsRef.current
      const current = list.find((part) => part.key === key)
      if (!current) return null

      const tentative = {
        ...current,
        x,
        y: preferY,
        z,
        shelved: false,
      }

      const snap = findSnapPose(tentative, list)
      if (snap) return { ...current, ...snap }

      if (isInShelfZone(x, list)) {
        const shelf = getNextShelfPosition(list.filter((part) => part.key !== key))
        return { ...current, ...shelf }
      }

      return null
    }

    const finishDrag = () => {
      const key = activeKey.current
      const wasSelectOnly = selectOnly.current

      if (!key) {
        selectOnly.current = false
        setOrbitEnabled(controlsRef, true)
        callbacksRef.current.onCameraLock?.(false)
        return
      }

      const pose = dragPoseRef.current?.key === key ? dragPoseRef.current : null
      const original = originPose.current
      const didMove = moved.current

      activeKey.current = null
      originPose.current = null
      pointerId.current = null
      moved.current = false
      selectOnly.current = false

      callbacksRef.current.onCameraLock?.(false)

      // Camera alleen weer aan als we niet meer boven een onderdeel hangen.
      setOrbitEnabled(controlsRef, !hoveringRef.current)

      if (wasSelectOnly || !didMove) {
        callbacksRef.current.onDragEnd({ key, pose: original, didMove: false })
        return
      }

      const finalized = pose ? commitPose(key, pose.x, pose.z, pose.y) : null
      callbacksRef.current.onDragEnd({
        key,
        pose: finalized || original,
        didMove: Boolean(finalized),
      })
    }

    const updateHover = (event) => {
      if (activeKey.current && !selectOnly.current) return

      const key = findPartKeyFromEvent(event)
      const overPart = Boolean(key)
      if (overPart === hoveringRef.current) {
        if (overPart) setOrbitEnabled(controlsRef, false)
        return
      }

      hoveringRef.current = overPart
      callbacksRef.current.onHoverPart?.(overPart)
      setOrbitEnabled(controlsRef, !overPart && !activeKey.current)
    }

    const onPointerMove = (event) => {
      const key = activeKey.current
      if (!key || selectOnly.current) {
        updateHover(event)
        return
      }
      if (pointerId.current != null && event.pointerId !== pointerId.current) return

      moved.current = true
      setOrbitEnabled(controlsRef, false)

      // Projecteer op een vast sleepvlak (lichte lift), niet op de snap-hoogte.
      const point = project(event, planeY.current)
      if (!point) return

      const next = previewPose(key, point.x, point.z)
      if (!next) return
      callbacksRef.current.onDragMove(next)
    }

    const onPointerUp = (event) => {
      if (pointerId.current != null && event.pointerId !== pointerId.current) return
      if (!activeKey.current && !selectOnly.current) return
      finishDrag()
    }

    const findPartKeyFromEvent = (event) => {
      const rect = element.getBoundingClientRect()
      pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1
      pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1
      raycaster.setFromCamera(pointer, camera)

      const hits = raycaster.intersectObjects(scene.children, true)
      for (const entry of hits) {
        let node = entry.object
        while (node) {
          if (node.userData?.partKey) return node.userData.partKey
          node = node.parent
        }
      }
      return null
    }

    const onPointerDownCapture = (event) => {
      const key = findPartKeyFromEvent(event)

      // Klik in lege ruimte: deselecteren.
      if (!key) {
        if (!activeKey.current) {
          callbacksRef.current.onSelect(null)
        }
        return
      }

      const part = partsRef.current.find((item) => item.key === key)
      if (!part) return

      hoveringRef.current = true
      callbacksRef.current.onHoverPart?.(true)

      // Eerste klik: alleen highlighten. Tweede klik (al geselecteerd): slepen.
      if (selectedKeyRef.current !== key) {
        selectOnly.current = true
        activeKey.current = key
        pointerId.current = event.pointerId
        moved.current = false
        originPose.current = null

        // Kort camera blokkeren zodat deze klik geen orbit start.
        setOrbitEnabled(controlsRef, false)
        // Sync ref meteen, anders denkt een snelle tweede klik dat hij nog niet geselecteerd is.
        selectedKeyRef.current = key
        callbacksRef.current.onSelect(key)
        return
      }

      selectOnly.current = false
      setOrbitEnabled(controlsRef, false)
      callbacksRef.current.onCameraLock?.(true)

      activeKey.current = key
      originPose.current = { ...part }
      planeY.current = Math.max(part.y, 0) + PART_SIZE.y * 0.35
      moved.current = false
      pointerId.current = event.pointerId

      callbacksRef.current.onSelect(key)
      callbacksRef.current.onDragStart(key, {
        ...part,
        y: planeY.current,
      })

      try {
        element.setPointerCapture(event.pointerId)
      } catch {
        // ignore
      }
    }

    const onPointerLeave = () => {
      if (activeKey.current && !selectOnly.current) return
      if (!hoveringRef.current) return
      hoveringRef.current = false
      callbacksRef.current.onHoverPart?.(false)
      if (!activeKey.current) setOrbitEnabled(controlsRef, true)
    }

    element.addEventListener('pointerdown', onPointerDownCapture, true)
    element.addEventListener('pointermove', onPointerMove)
    element.addEventListener('pointerup', onPointerUp)
    element.addEventListener('pointercancel', onPointerUp)
    element.addEventListener('pointerleave', onPointerLeave)

    return () => {
      element.removeEventListener('pointerdown', onPointerDownCapture, true)
      element.removeEventListener('pointermove', onPointerMove)
      element.removeEventListener('pointerup', onPointerUp)
      element.removeEventListener('pointercancel', onPointerUp)
      element.removeEventListener('pointerleave', onPointerLeave)
      setOrbitEnabled(controlsRef, true)
    }
  }, [camera, gl, scene, controlsRef, raycaster, pointer, plane, hit])

  return null
}

function PartInstance({ part, selected, dragPose }) {
  const pose = dragPose?.key === part.key ? dragPose : part

  return (
    <group
      userData={{ partKey: part.key }}
      position={[pose.x, pose.y, pose.z]}
      rotation={[0, pose.rotY || 0, 0]}
    >
      <PartMesh partId={part.id} highlighted={selected} />
    </group>
  )
}

function CameraFramer({ parts }) {
  const camera = useThree((state) => state.camera)
  const controls = useThree((state) => state.controls)
  const framed = useRef(false)

  useEffect(() => {
    if (!parts.length) return

    let minX = Infinity
    let maxX = -Infinity
    let minZ = Infinity
    let maxZ = -Infinity
    let maxY = PART_SIZE.y

    parts.forEach((part) => {
      minX = Math.min(minX, part.x - PART_SIZE.x / 2)
      maxX = Math.max(maxX, part.x + PART_SIZE.x / 2)
      minZ = Math.min(minZ, part.z - PART_SIZE.z / 2)
      maxZ = Math.max(maxZ, part.z + PART_SIZE.z / 2)
      maxY = Math.max(maxY, part.y + PART_SIZE.y)
    })

    const center = new Vector3((minX + maxX) / 2, maxY * 0.4, (minZ + maxZ) / 2)
    const size = Math.max(maxX - minX, maxY, maxZ - minZ, 0.12)
    const distance = (size * 0.95) / Math.tan((camera.fov * Math.PI) / 360)

    camera.near = Math.max(distance / 200, 0.001)
    camera.far = Math.max(distance * 100, 50)
    camera.updateProjectionMatrix()

    // Eerste keer: kijk naar het start-huis. Daarna alleen limieten verruimen
    // zodat je naar rechts geplaatste onderdelen kunt bereiken zonder te forceren.
    if (!framed.current) {
      framed.current = true
      camera.position.set(
        center.x + distance * 1.05,
        center.y + distance * 0.5,
        center.z + distance * 1.2,
      )
      camera.lookAt(center)
      if (controls) {
        controls.target.copy(center)
      }
    }

    if (controls) {
      controls.minDistance = Math.min(controls.minDistance || distance * 0.35, distance * 0.25)
      controls.maxDistance = Math.max(distance * 6, 2.5)
      controls.update()
    }
  }, [parts, camera, controls])

  return null
}

useGLTF.preload(MODEL_URL)

function LegoWorld({
  parts,
  selectedKey,
  onSelect,
  onPartPoseChange,
  controlsRef,
  onCameraLock,
  onHoverPart,
}) {
  const [dragPose, setDragPose] = useState(null)

  return (
    <>
      <CameraFramer parts={parts} />
      <DragController
        parts={parts}
        selectedKey={selectedKey}
        dragPose={dragPose}
        controlsRef={controlsRef}
        onSelect={onSelect}
        onCameraLock={onCameraLock}
        onHoverPart={onHoverPart}
        onDragStart={(_key, pose) => setDragPose(pose)}
        onDragMove={(pose) => setDragPose(pose)}
        onDragEnd={(result) => {
          setDragPose(null)
          if (result?.didMove && result.pose) {
            onPartPoseChange(result.key, result.pose)
          }
        }}
      />

      {parts.map((part) => (
        <PartInstance
          key={part.key}
          part={part}
          selected={selectedKey === part.key}
          dragPose={dragPose}
        />
      ))}

      <ContactShadows
        position={[0, 0.001, 0]}
        opacity={0.2}
        scale={3.2}
        blur={2.2}
        far={1.2}
        color="#0f110f"
      />
    </>
  )
}

function ShiftPanBridge() {
  const controls = useThree((state) => state.controls)

  useEffect(() => {
    if (!controls) return

    controls.enablePan = true
    controls.screenSpacePanning = true
    if (controls.listenToKeyEvents) {
      controls.listenToKeyEvents(window)
    }

    const onKeyDown = (event) => {
      if (event.key !== 'Shift') return
      controls.mouseButtons.LEFT = MOUSE.PAN
    }
    const onKeyUp = (event) => {
      if (event.key !== 'Shift') return
      controls.mouseButtons.LEFT = MOUSE.ROTATE
    }
    const onBlur = () => {
      controls.mouseButtons.LEFT = MOUSE.ROTATE
    }

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
      controls.stopListenToKeyEvents?.()
    }
  }, [controls])

  return null
}

function LegoScene({ parts, selectedKey, onSelect, onPartPoseChange }) {
  const controlsRef = useRef(null)
  const [cameraLocked, setCameraLocked] = useState(false)
  const [hoverPart, setHoverPart] = useState(false)

  return (
    <div
      className={`lego-scene${hoverPart || cameraLocked ? ' lego-scene--over-part' : ''}`}
      onContextMenu={(event) => event.preventDefault()}
    >
      <Canvas
        camera={{ position: [0.5, 0.3, 0.55], fov: 35, near: 0.001, far: 50 }}
        dpr={[1, 1.75]}
        gl={{ antialias: true, alpha: true }}
        style={{ background: 'transparent', touchAction: 'none' }}
      >
        <hemisphereLight args={['#f7f2ea', '#537994', 0.6]} />
        <ambientLight intensity={0.5} />
        <directionalLight position={[2.5, 4, 2]} intensity={1.3} />
        <directionalLight position={[-2, 1.5, -1.5]} intensity={0.4} />
        <Suspense fallback={null}>
          <LegoWorld
            parts={parts}
            selectedKey={selectedKey}
            onSelect={onSelect}
            onPartPoseChange={onPartPoseChange}
            controlsRef={controlsRef}
            onCameraLock={setCameraLocked}
            onHoverPart={setHoverPart}
          />
        </Suspense>
        <OrbitControls
          ref={controlsRef}
          makeDefault
          enabled={!cameraLocked && !hoverPart}
          enableDamping
          enablePan
          screenSpacePanning
          dampingFactor={0.08}
          rotateSpeed={0.7}
          zoomSpeed={0.85}
          panSpeed={0.9}
          keyPanSpeed={12}
          maxPolarAngle={Math.PI * 0.49}
          mouseButtons={{
            LEFT: MOUSE.ROTATE,
            MIDDLE: MOUSE.PAN,
            RIGHT: MOUSE.PAN,
          }}
        />
        <ShiftPanBridge />
      </Canvas>
    </div>
  )
}

export default LegoScene
