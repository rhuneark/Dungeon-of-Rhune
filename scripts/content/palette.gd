class_name Palette
## The game's colours, in one place: the 3D world, the UI and the loot all read
## these. About 60% INK (cool, quiet, dark), 30% BONE (warm off-white: text, the
## hero, moonlit edges), 10% EMBER (firelight and gold, the complement of ink).
## Each strong hue means ONE thing, so a glance is enough:
##   GOLD   yours / active / worth money       DANGER  hurts you, or your life
##   RHUNE  rhune magic, in the world and bags GOOD    a success, a bonus
## Item tiers are spaced round the wheel: magic blue, rare yellow, unique
## orange, rhunes teal. Don't add a colour; pick the one that means it.

# ---- ink: panels and stone
const VOID := "#05060a"
const WELL := "#090b11"
const PANEL := "#10131b"
const RAISED := "#191d28"
const BUTTON := "#232938"
const BUTTON_HI := "#303850"
const LINE := "#2c3344"
const EDGE := "#5b6680"
# ---- bone: text
const BONE := "#ece5d3"
const ASH := "#abaebb"
const MIST := "#747b8d"
# ---- ember and the meanings
const GOLD := "#e2b566"
const EMBER := "#ff8f42"
const DANGER := "#e2584c"
const BLOOD := "#a3232f"
const GOOD := "#84c285"
const FLASK := "#b08be6"
# ---- item tiers
const CRUDE := "#7d8290"
const MAGIC := "#7ea6ff"
const RARE := "#ffe169"
const UNIQUE := "#ff9d4a"
const RHUNE := "#5fe0cc"
