import { cheatOf } from '../src/oth/cheats'

// THE CHEAT CODES (cheats.ts): the two codes read case- and space-blind; nothing else is one
let bad = 0
const is = (s: string, want: string | null) => { const got = cheatOf(s); if (got !== want) { bad++; console.log(`FAIL ${JSON.stringify(s)}: ${got} ≠ ${want}`) } }
is('CARGETALL', 'cars'); is('cargetall', 'cars'); is('  CarGetAll ', 'cars'); is('CAR GET ALL', 'cars')
is('INFMONEY', 'money'); is('infmoney', 'money'); is('INF MONEY', 'money')
for (const s of ['', 'hi', 'CARGETAL', 'CARGETALLL', 'INFMONEYS', 'gg', 'on my way', 'CARGETALL INFMONEY', 'money', 'cars'])
  is(s, null)
console.log(bad ? `${bad} failed` : 'cheats: all pass')
if (bad) process.exit(1)
