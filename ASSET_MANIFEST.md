# Asset Manifest

## Delivered (2026-12-01) — `frontend/apps/character-lab/public/assets/character/matt/`
| File | What | Source | Status |
|---|---|---|---|
| minimave_matt.glb | Mini Mave (CC3+ "Matt"): body, hair, teeth, tongue, eyes, 34+3 morphs, owner performance clip | Owner (own licence) → `build_matt.py` | ✅ |
| armchair.glb | Aqua armchair (conversation seat) | Owner → `build_prop.py` | ✅ |
| laptop.glb | Open laptop (working moments) | Owner → `build_prop.py` (PROP_INCLUDE=Open) | ✅ |
| headphones.glb | JBL over-ear headphones (music moment) | Owner → `build_prop.py` (tinted) | ✅ |
| cat.glb | Tabby cat (cat moment) | Owner → `build_prop.py` (decimated 10 %) | ✅ |
| dog.glb | German Shepherd (dog moment) | Owner → `build_prop.py` (decimated 8 %) | ✅ |

The bike (`veh_bike_street_generic`) is removed from scope by the owner. Everything below is the original plan.

# Asset Manifest (planned)

Status key: ⬜ not started · 🟨 in progress · ✅ done and validated · ❌ unavailable. Every ID must map to a real file before it is marked ✅. Source key: CC = Character Creator 5, BL = Blender, MX = Mixamo, MC = video mocap, AI3D = Meshy/Tripo + cleanup, RT = runtime code.

## Character core
| ID | Description | Source | Status |
|---|---|---|---|
| chr_minimave_base | Body, head, canonical rig, ARKit + viseme morphs | CC/BL | ⬜ |
| chr_minimave_hair | Hair cards | CC/BL | ⬜ |
| chr_minimave_beard | Beard + moustache cards/shell | CC/BL | ⬜ |
| acc_glasses_signature | Clear soft-square frames, head socket | BL | ⬜ |
| chr_minimave_lod1 | Low-quality mode | BL | ⬜ |

## Outfits (garments bind to the canonical skeleton)
| Outfit ID | Garments | Status |
|---|---|---|
| out_signature_casual_01 | gar_top_bomber_tan, gar_top_tee_black, gar_bottom_jeans_lightblue, gar_shoes_sneaker_white | ⬜ |
| out_streetwear_01 / _02 | gar_top_hoodie_black, gar_top_tee_oversized, gar_bottom_cargo_cream, gar_bottom_relaxed, sneakers | ⬜ |
| out_sporty_01 / _02 | gar_top_sports_tee, gar_top_jersey, gar_bottom_trackpants, gar_bottom_joggers, gar_shoes_trainer | ⬜ |
| out_ethnic_01 / _02 / _03 | gar_top_kurta_cream_pattern, gar_top_kurta_red_earthy, gar_top_kurta_plain, gar_bottom_trouser_cream, gar_shoes_loafer/sandal | ⬜ |
| out_festive_01 | gar_top_kurta_festive, acc_watch, footwear variant | ⬜ |
| out_formal_01 / _02 / _03 | gar_top_shirt_black_formal, smart-casual shirt + trousers, gar_suit, traditional formal | ⬜ |
| out_winter_01 | gar_top_layered_jacket, gar_top_sweater, acc_scarf, warm trousers, boots | ⬜ |
| out_home_01 | tee, gar_top_sweatshirt, relaxed trousers, socks/slides | ⬜ |
| out_travel_01 | gar_top_overshirt, tee, cargo, acc_backpack, shoes | ⬜ |
| out_college_01 | campus tee (generic lettering), sweatshirt, jeans, sneakers | ⬜ |
| out_beach_01 | gar_top_shirt_short_sleeve, gar_bottom_shorts, gar_shoes_sandal | ⬜ |
| out_traditional_simple_01 | gar_top_kurta_plain_light, cream trousers, simple footwear | ⬜ |

## Accessories & props
acc_watch, acc_scarf, acc_backpack, acc_headphones, acc_earbuds, prop_phone, prop_laptop, prop_guitar, prop_microphone, prop_coffee_cup, prop_book, prop_pillow, acc_helmet_moto: all ⬜ (BL or AI3D).

## Vehicle
veh_bike_street_generic: separate wheels, steering, handlebars, headlight, indicators, kickstand, rider sockets. ⬜ (AI3D/BL)

## Animation clips (IDs from spec 03 plus the directive)
- **Core (MX/RT):** idle_breath, idle_blink(RT), look_around, look_visitor(RT), listen_nod, head_shake, think_glance, hand_chin, shrug_playful, point_side, greet_wave, thumbs_up, arms_crossed, hands_pockets, sit, stand, lean, laugh_soft, clap, celebrate, happy_bounce, goodnight_yawn, sleep, stretch, walk, turn, goodbye_wave, heart_hands(MC). All ⬜
- **Dance (MX/MC):** dance_goofy, dance_happy, dance_celebration, dance_random(RT selector), dance_sway, dance_bhangra_inspired(MC), dance_sing_along. All ⬜
- **Singing (BL/RT):** sing_idle, sing_mic, sing_gesture. All ⬜
- **Activities:** guitar_play, headphones_on/listen/off, laptop_type/think, book_read/page_turn, coffee_sip, relax_lean_back, travel_backpack_adjust/look_map. All ⬜
- **Bike (BL/MC):** bike_stand_pose, bike_helmet_hold, bike_put_helmet, bike_inspect, bike_mount, bike_idle_seated, bike_ride_loop, bike_signal_left, bike_signal_right, bike_slow_stop, bike_wave, bike_thumbs_up, bike_dismount. All ⬜

## Expression presets (RT, data-only once morphs exist)
neutral, happy, gentle_smile, big_smile, laughing, mischievous, caring, thoughtful, thinking, confused, surprised, shocked, annoyed, mock_offended, sleepy, yawning, relaxed, cool_confident, sad_concerned, shy, excited, curious, listening, speaking, singing. All ⬜

## Audio
Original song library (silly, Telugu-English, cheer-up, good-morning, goodnight, celebration) with lyrics and viseme tracks. ⬜ Source to be chosen per licence (D-music).
