import { group, Groups, PhysicsWorld } from '../src/physics/PhysicsWorld'
import { TruckSim, type TruckTune } from '../src/gameplay/vehicle/VehicleSim'
import { SPECS } from '../src/gameplay/vehicle/specs'
import { resolveSpec } from '../src/gameplay/vehicle/drivetrain/spec'
import { Surf } from '../src/gameplay/vehicle/drivetrain/tyre'
import { upgradedSpec } from '../src/gameplay/vehicle/upgrades'
const R = await PhysicsWorld.load()
const m = { wheelPos: [[-0.719, 0.3, -1.285], [0.719, 0.3, -1.285], [-0.719, 0.3, 1.285], [0.719, 0.3, 1.285]] as [number, number, number][], wheelRadius: 0.3, half: { x: 0.857, y: 0.605, z: 2.159 } }
const p = new PhysicsWorld(R), g = p.world.createRigidBody(R.RigidBodyDesc.fixed())
p.world.createCollider(R.ColliderDesc.cuboid(4000, 0.5, 4000).setTranslation(0, -0.5, 0).setCollisionGroups(group(Groups.Terrain, 0xffff)), g)
const spec = SPECS.e30
const stock: TruckTune = { power: spec.power.peakPower, force: Math.min(22, 8 + spec.mass.kerb / 300), boost: 2, grip: 2.4, suspension: 40, tyre: 1, mass: spec.mass.kerb }
const t = new TruckSim(p, m, { ...stock }); t.setDrivetrain(resolveSpec(upgradedSpec(spec, undefined), m), stock)
t.drivetrain!.aids = 'full'; t.offroadAssist = true
t.surface = (_x, _z, o) => { o.w.fill(0); o.w[Surf.Asphalt] = 1; o.wet = 0; o.rough = 0; o.stones = 0 }
t.place(0, 0, 0, 0); t.speedLimit = 36 / 3.6
Object.assign(t.controls, { throttle: 0, steer: 0 })
for (let i = 0; i < 60; i++) { t.step(1 / 60); p.world.step() }
t.controls.throttle = -1
const D = t.drivetrain! as unknown as { gas: number; selector: string; gearLabel: string; brake: number }
for (let i = 0; i < 15 * 60; i++) { t.step(1 / 60); p.world.step(); if (i % 30 === 0) console.log((i / 60).toFixed(1), (t.speed * 3.6).toFixed(1), D.selector, D.gearLabel, 'gas', D.gas.toFixed(2), 'brake', D.brake.toFixed(2)) }
