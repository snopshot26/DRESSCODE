import { useEffect, useRef, useState } from 'react'
import * as T from 'three'
import { colors, type Garment, type Profile } from '../domain/model'

export function Mannequin({ items, profile }: { items: Garment[]; profile: Profile }) {
  const host = useRef<HTMLDivElement>(null)
  const currentAngle = useRef(15)
  const [angle, turn] = useState(15)
  const [failed, fail] = useState(false)
  const rotate = useRef<(v: number) => void>(() => {})
  useEffect(() => {
    const root = host.current!
    let renderer: T.WebGLRenderer
    try {
      renderer = new T.WebGLRenderer({ antialias: true, alpha: true })
    } catch {
      fail(true)
      return
    }
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio))
    root.append(renderer.domElement)
    const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 20)
    camera.position.set(0, 1, 5)
    camera.lookAt(0, 0.89, 0)
    const scene = new T.Scene(),
      body = new T.Group()
    scene.add(body, new T.HemisphereLight(0xfff8ef, 0xd2c6bf, 1.65))
    const light = new T.DirectionalLight(0xfff7ec, 2.4)
    light.position.set(-3, 5, 4)
    scene.add(light)
    const fill = new T.DirectionalLight(0xffffff, 1.5)
    fill.position.set(2, 3, -4)
    scene.add(fill)
    const scale = (cm: number) => Math.min(1.24, Math.max(0.8, cm / 170))
    const height = scale(profile.height ?? 170)
    const radius = (cm: number) => Math.min(0.255, Math.max(0.108, cm / 530 / height))
    const chest = radius(profile.chest ?? 92),
      waist = radius(profile.waist ?? 75),
      hip = radius(profile.hips ?? 96)
    const slots = (slot: Garment['slot']) => items.find((i) => i.slot === slot)
    const color = (item?: Garment) => (item ? colors[item.color][1] : '#bca58e')
    const upper = slots('outer') ?? slots('layer') ?? slots('top') ?? slots('one')
    const bottom = slots('bottom'),
      dress = slots('one'),
      shoe = slots('shoes')
    function add(geometry: T.BufferGeometry, c: string, x = 0, y = 0, z = 0) {
      const m = new T.Mesh(
        geometry,
        new T.MeshStandardMaterial({ color: c, roughness: 0.78, side: T.DoubleSide }),
      )
      m.position.set(x, y, z)
      body.add(m)
      return m
    }
    function oval(x: number, y: number, z: number, w: number, h: number, depth: number, c: string) {
      const m = add(new T.SphereGeometry(1, 32, 20), c, x, y, z)
      m.scale.set(w, h, depth)
    }
    function cloth(rows: number[][], c: string, x = 0) {
      const points = new T.SplineCurve(rows.map(([r, y]) => new T.Vector2(r, y))).getPoints(48)
      const m = add(new T.LatheGeometry(points, 48), c, x)
      m.scale.z = 0.76
      return m
    }
    const skin = '#c8b39f'
    oval(0, 1.568, 0, 0.093, 0.124, 0.096, skin)
    add(new T.CylinderGeometry(0.054, 0.065, 0.14), skin, 0, 1.43)
    const ease = upper?.fit === 'loose' ? 0.03 : 0.009
    cloth(
      [
        [0, 0.808],
        [hip + 0.003, 0.826],
        [hip + 0.01, 0.915],
        [waist + ease, 1.065],
        [chest + ease, 1.246],
        [chest + 0.006, 1.333],
        [0.076, 1.406],
        [0.056, 1.407],
      ],
      color(upper),
    )
    const skirt = !!dress || bottom?.asset === 'skirt'
    if (skirt)
      cloth(
        [
          [hip + 0.115, 0.56],
          [hip + 0.065, 0.78],
          [hip + 0.026, 0.92],
          [waist + ease + 0.01, 1.07],
        ],
        color(dress ?? bottom),
      )
    for (const sign of [-1, 1]) {
      const x = sign * hip * 0.5
      const pants = bottom && !skirt ? color(bottom) : skin
      cloth(
        [
          [0.036, 0.06],
          [0.047, 0.19],
          [0.065, 0.35],
          [0.053, 0.47],
          [hip * 0.46, 0.72],
          [hip * 0.515, 0.865],
          [0.003, 0.918],
        ],
        pants,
        x,
      )
      if (bottom?.asset === 'shorts')
        cloth(
          [
            [0.079, 0.05],
            [0.063, 0.12],
            [0.066, 0.35],
            [0.059, 0.46],
            [0.079, 0.653],
          ],
          skin,
          x,
        )
      oval(x, 0.06, 0.045, 0.064, 0.058, 0.127, color(shoe))
      const shoulder = chest + 0.021
      const arm = add(new T.CapsuleGeometry(0.05, 0.46, 8, 20), skin, sign * (shoulder + 0.046), 1.06)
      arm.rotation.z = sign * 0.155
      oval(sign * (shoulder + 0.095), 0.765, 0.012, 0.041, 0.078, 0.044, skin)
      const length =
        upper?.slot === 'outer' ||
        upper?.slot === 'layer' ||
        ['cream', 'oxford', 'hoodie'].includes(upper?.asset ?? '')
          ? 0.43
          : 0.135
      const sleeve = add(
        new T.CapsuleGeometry(0.068, length, 8, 24),
        color(upper),
        sign * (shoulder + length * 0.075),
        1.314 - length / 2,
      )
      sleeve.rotation.z = sign * 0.155
    }
    if (slots('extra')?.asset === 'scarf')
      cloth(
        [
          [0.115, 1.34],
          [0.125, 1.395],
          [0.084, 1.449],
        ],
        color(slots('extra')),
      )
    add(new T.CylinderGeometry(0.43, 0.46, 0.036, 64), '#baab95', 0, -0.024)
    const render = () => renderer.render(scene, camera)
    rotate.current = (v) => {
      body.rotation.y = (v * Math.PI) / 180
      render()
    }
    rotate.current(currentAngle.current)
    const resize = new ResizeObserver(() => {
      const ratio = root.clientWidth / root.clientHeight
      camera.left = -ratio
      camera.right = ratio
      camera.updateProjectionMatrix()
      renderer.setSize(root.clientWidth, root.clientHeight)
      render()
    })
    resize.observe(root)
    return () => {
      resize.disconnect()
      body.children.forEach((obj) => {
        if (obj instanceof T.Mesh) {
          obj.geometry.dispose()
          obj.material.dispose()
        }
      })
      renderer.dispose()
      renderer.domElement.remove()
    }
  }, [items, profile])
  return (
    <>
      <div ref={host} className="dc-stage" role="img" aria-label="Three-dimensional outfit silhouette">
        {failed && <p>3D requires WebGL 2. Use the photo preview instead.</p>}
      </div>
      <label className="dc-range">
        Rotate{' '}
        <input
          type="range"
          min="-180"
          max="180"
          value={angle}
          onChange={(e) => {
            currentAngle.current = +e.target.value
            turn(currentAngle.current)
            rotate.current(+e.target.value)
          }}
        />
        {angle}°
      </label>
      <p className="dc-note">
        Approximate proportions from height, chest, waist and hips. Missing measurements use defaults.
        The outermost color covers layers. Small accessories and fabric drape are not simulated.
      </p>
    </>
  )
}
