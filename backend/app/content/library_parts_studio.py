"""Structured studio & character customization collections:
outfits (110), accessories (105), expressions_moods (110), character_actions (110), environments_themes (110).
Every entry maps to real Maverick 3D rig states, textures/tints, accessories, clips, moods, or scenes.
"""
from __future__ import annotations


def _item(col: str, idx: int, title: str, cat: str, body: str, tags: str = "", mood: str = "happy", diff: str = "light", meta: dict | None = None) -> dict:
    return {
        "id": f"{col}-{idx:03d}",
        "collection": col,
        "title": title,
        "category": cat,
        "body": body,
        "tags": tags,
        "mood": mood,
        "difficulty": diff,
        "meta": meta or {},
        "sort_order": idx,
    }


# ------------------------------------------------------------------ 13. OUTFITS & WARDROBE CATEGORIES (14 categories × 8 combos = 112)
# Only categories whose silhouettes match the real rigged button-shirt / slim trousers / sneakers GLB
# (+ scarf/watch/glasses) mark `assetReady: True` for live 3D texture/PBR styling. Distinct silhouettes
# (hoodie, kurta, festive sherwani, athletic jersey, home tee, resort shorts, tailored suit coat) stay
# honestly marked `assetReady: False` (`requiresMesh`) rather than faking clothes with colored primitives.
_WARDROBE_SPECS = [
    # (category_id, category_label, assetReady, variants: [(title, shirtTint, jeansTint, shoesTint, weave, pattern, acc, body)])
    (
        "signature_casual",
        "Signature Casual",
        True,
        [
            ("Signature Cream & Sky Denim", "#d8bf98", "#9eb8d6", "#f1eee8", "oxford", "solid", "glasses", "Boss's classic cotton beige overshirt with soft light-wash denim and clean white sneakers."),
            ("Warm Sand & Faded Indigo", "#dfc9a6", "#8ca8c8", "#f4f1ea", "oxford", "solid", "watch", "Relaxed sand weave paired with brushed denim and minimal wrist accents."),
            ("Oatmeal Twill & Classic Blue", "#e6d8c3", "#7d99ba", "#eeebe4", "linen", "solid", "glasses", "Breathable oatmeal textured cotton tailored cleanly for sunny afternoon strolls."),
            ("Muted Wheat & Stone Wash", "#d1b78d", "#a5bed9", "#f6f4ef", "oxford", "heather", "earbuds", "Soft heather-flecked wheat weave keeping Signature Mini Mave warmth intact."),
            ("Buttercream Oxford & Ice Blue", "#ebd9b7", "#aec5df", "#ffffff", "oxford", "solid", "glasses", "Bright cream collar finish designed for effortless living-room lightness."),
            ("Driftwood Beige & Denim", "#ccb599", "#879db8", "#edeae3", "linen", "solid", "watch", "Grounded earth-beige drape with subtly matte woven cotton sheen."),
            ("Almond Linen & Soft Wash", "#e2ccb0", "#9db6d1", "#f3efe8", "linen", "heather", "glasses", "Airy matte linen response tuned for soft garden light."),
            ("Chai Cream & Classic Jeans", "#d6bea0", "#7c94b0", "#f0ece4", "oxford", "solid", "headphones", "Cozy café chai palette anchored in his everyday denim fit."),
        ],
    ),
    (
        "everyday_casual",
        "Everyday Casual",
        True,
        [
            ("Sage Breeze & Soft Slate", "#c7d8c6", "#586675", "#f3efe6", "oxford", "solid", "watch", "Calm sage oxford shirt with soft charcoal-slate jeans."),
            ("Chambray Sky & Dark Indigo", "#a7bfd8", "#3b4c63", "#f6f4ef", "denim", "solid", "glasses", "Lightweight sky chambray with deep grounded indigo denim."),
            ("Warm Terracotta & Washed Denim", "#d69a82", "#697e96", "#f4efe8", "linen", "heather", "watch", "Muted clay-rose cotton bringing effortless daily contrast."),
            ("Pebble Grey & Raw Wash", "#cfd2d6", "#425061", "#f8f6f2", "oxford", "solid", "earbuds", "Clean understated grey shirt paired with crisp dark trousers."),
            ("Dusky Lavender & Denim", "#cfc6de", "#526378", "#f7f4fb", "oxford", "solid", "glasses", "Soft muted lavender weave balancing cool denim contrast."),
            ("Olive Moss & Faded Black", "#a5b19b", "#45484f", "#eeeae2", "linen", "solid", "watch", "Everyday botanical olive paired with charcoal jeans."),
            ("Peach Dusk & Indigo", "#e8c0ab", "#485e78", "#fbf7f2", "oxford", "solid", "glasses", "Warm peach-cream cotton glow for relaxed afternoon chats."),
            ("Warm Sand Check & Denim", "#decbb0", "#5d738d", "#f3efe8", "oxford", "microcheck", "watch", "Fine micro-check weave adding tactile depth without visual noise."),
        ],
    ),
    (
        "smart_casual",
        "Smart Casual",
        True,
        [
            ("Crisp Ivory & Obsidian", "#f5f1e8", "#2d323b", "#f4f2ee", "oxford", "solid", "watch", "Tailored ivory cotton collar contrasting razor-clean dark trousers."),
            ("Midnight Blue Stripe & Slate", "#5b718f", "#3e4652", "#f5f3ee", "oxford", "stripe", "glasses", "Fine vertical pinstripe weave for polished cafe conversations."),
            ("Espresso Woven & Sandstone", "#7c6151", "#b5a694", "#f4efe8", "oxford", "solid", "watch", "Rich roasted-espresso shirt against warm stone slim trousers."),
            ("Steel Check & Dark Denim", "#8998a8", "#303b4a", "#f2efe9", "oxford", "microcheck", "glasses", "Structured muted steel micro-check for composed evening outings."),
            ("Powder Blue Oxford & Charcoal", "#c9daeb", "#3b3f47", "#f7f5f0", "oxford", "solid", "watch", "Fresh morning button-down tucked cleanly into charcoal denim."),
            ("Taupe Silk-Matte & Deep Navy", "#baa898", "#2f3d52", "#f4f1ea", "linen", "solid", "glasses", "Refined taupe linen texture framed with classic navy lowers."),
            ("Forest Pine & Ash Trousers", "#5c7063", "#8a8d91", "#f3f0ea", "oxford", "solid", "watch", "Understated forest weave bringing depth to neutral trousers."),
            ("Warm Oatmeal Check & Black", "#e0d5c3", "#2b2d33", "#f6f4ef", "oxford", "microcheck", "glasses", "Crisp collared check tuned for gallery walks or dinner chats."),
        ],
    ),
    (
        "college",
        "College Outfit",
        True,
        [
            ("Plaid Campus Check & Jeans", "#b9736b", "#6482a6", "#f5f2eb", "oxford", "microcheck", "backpack", "Everyday checkered cotton shirt paired cleanly with faded jeans and backpack."),
            ("Mustard Sun Check & Indigo", "#d8b46d", "#48607e", "#f7f4ed", "oxford", "microcheck", "backpack", "Warm ochre check bringing cheerful lecture-hall energy."),
            ("Slate Overshirt & Faded Wash", "#7b8a99", "#8ba6c4", "#f4f2ec", "oxford", "heather", "headphones", "Layered matte heather shirt with headphones ready for library sprints."),
            ("Forest Tartan & Raw Denim", "#5f7a65", "#43536b", "#f2efe8", "oxford", "microcheck", "backpack", "Grounded campus check balanced against deep blue denim."),
            ("Brick Cotton & Washed Black", "#a85d56", "#3d4047", "#f5f2eb", "linen", "solid", "glasses", "Easygoing cuffed aesthetic with clean everyday backpack option."),
            ("Sky Striped Oxford & Denim", "#a9c8e3", "#6782a1", "#ffffff", "oxford", "stripe", "watch", "Relaxed vertical-stripe collar look for breezy quad mornings."),
            ("Coffee Brown Check & Jeans", "#8f6f5a", "#7f9bb8", "#f3efe7", "oxford", "microcheck", "earbuds", "Earthy study-session check paired with comfortable sneakers."),
            ("Denim-on-Denim Light & Deep", "#7d9ec0", "#3a495e", "#f4f2ec", "denim", "solid", "glasses", "Tonal indigo chambray upper over structured dark-wash jeans."),
        ],
    ),
    (
        "office",
        "Office Outfit",
        True,
        [
            ("Ice Oxford & Navy Trousers", "#e8eff7", "#2d3b52", "#edeae3", "oxford", "solid", "watch", "Pressed pale-blue button shirt matched with clean dark trousers."),
            ("Crisp White Stripe & Slate", "#f2f4f7", "#3f4650", "#f1eee8", "oxford", "stripe", "glasses", "Sharp desk-ready vertical pinstripe with brass wristwatch focus."),
            ("Soft Lilac Oxford & Charcoal", "#dcd6ea", "#353942", "#eeebe4", "oxford", "solid", "watch", "Subtle tailored lavender-grey button-down with dark lowers."),
            ("Muted Steel Blue & Graphite", "#70859c", "#2d3138", "#f0ede6", "oxford", "solid", "glasses", "Composed slate shirt tuned for focused deep work."),
            ("Eggshell Matte & Deep Brown", "#f0eadf", "#4c4039", "#ede9e2", "oxford", "solid", "watch", "Warm architectural eggshell paired with dark umber trousers."),
            ("Fine Micro-Grid & Indigo", "#dce3ec", "#314157", "#f3f1eb", "oxford", "microcheck", "glasses", "Clean hairline grid weaving structure into weekday staples."),
            ("Sage Grey Formal & Black", "#aebab3", "#2b2d33", "#edeae3", "oxford", "solid", "watch", "Muted mineral-sage woven shirt over tailored black lowers."),
            ("Pale Ivory Twill & Espresso", "#f4efe4", "#473b35", "#f1eee7", "oxford", "solid", "glasses", "Soft matte twill keeping long workday focus effortlessly tidy."),
        ],
    ),
    (
        "travel",
        "Travel",
        True,
        [
            ("Sandstone Field Shirt & Denim", "#d6be9c", "#50647c", "#edeae2", "linen", "heather", "backpack", "Rugged matte sandstone travel shirt paired with sturdy denim and backpack."),
            ("Olive Explorer Weave & Slate", "#7e8a6f", "#454a52", "#e8e3da", "linen", "solid", "backpack", "Earthy utility-toned cotton ready for train stations & scenic paths."),
            ("Khaki Roadtrip & Mid Wash", "#c4ae8c", "#6c86a3", "#f0ece3", "oxford", "solid", "earbuds", "Clean desert-khaki button shirt built for daylight miles."),
            ("Charcoal Transit & Stone", "#5b6069", "#a39a8c", "#f3efe8", "oxford", "heather", "backpack", "Low-glare charcoal weave hiding transit creases naturally."),
            ("Warm Rust Travel & Indigo", "#b36f58", "#3e5169", "#edeae2", "linen", "solid", "glasses", "Autumn highway terracotta cotton framed by deep indigo jeans."),
            ("Cool Fog & Trek Grey", "#c7ccd1", "#4b5259", "#edeae3", "linen", "heather", "backpack", "Cloud-grey matte travel kit built for crisp hilltop mornings."),
            ("Moss Stripe & Earth Denim", "#6d7d64", "#4d453f", "#f0ece4", "linen", "stripe", "watch", "Breathable botanical stripe with comfortable walking sneakers."),
            ("Monsoon Trail & Deep Slate", "#748696", "#373d45", "#e9e6de", "oxford", "solid", "backpack", "Storm-blue matte shirt prepared for sudden drizzle."),
        ],
    ),
    (
        "winter",
        "Winter",
        True,
        [
            ("Espresso Knit Shirt & Wool Scarf", "#6b5040", "#3a4554", "#ede9e0", "knit", "heather", "scarf", "Textured knit-weave shirt + burgundy wool scarf; full overcoat mesh planned later."),
            ("Oatmeal Heavy Weave & Scarf", "#d8ccb8", "#3f4650", "#efeae1", "knit", "heather", "scarf", "Warm heavy-cotton texture anchored with draped winter scarf."),
            ("Deep Pine Knit & Charcoal", "#455c4e", "#2d3036", "#edeae3", "knit", "heather", "scarf", "Cozy pine-green woven warmth for cool rainy garden evenings."),
            ("Burgundy Flannel Check & Denim", "#854148", "#435368", "#efeae2", "knit", "microcheck", "scarf", "Classic winter flannel check paired with sturdy dark indigo."),
            ("Charcoal Heather & Ash Jeans", "#525761", "#686e75", "#edeae3", "knit", "heather", "scarf", "Layered wool-feel surface with wrapped neck scarf accent."),
            ("Camel Flannel & Dark Wash", "#bf986b", "#38475c", "#f2ede4", "knit", "solid", "scarf", "Rich camel-toned brushed fabric keeping winter light warm."),
            ("Midnight Blue Knit & Obsidian", "#3b4c68", "#27292e", "#ece9e2", "knit", "heather", "scarf", "Deep evening winter tones crafted on existing collared shirt rig."),
            ("Spiced Cocoa & Warm Stone", "#7d5748", "#9e9386", "#f1ede4", "knit", "microcheck", "scarf", "Cozy café-season check paired cleanly with wool scarf."),
        ],
    ),
    (
        "formal",
        "Formal",
        True,
        [
            ("Pure Ivory Formal & Obsidian", "#f7f5f0", "#26282e", "#e9e6df", "oxford", "solid", "watch", "Sharp minimalist formal shirt & black trousers (structured blazer GLB planned)."),
            ("Midnight Black Shirt & Charcoal", "#2f3238", "#3d414a", "#e5e3de", "oxford", "solid", "watch", "Sleek tonal monochrome evening shirt styling."),
            ("Soft Silver Grey & Onyx", "#d5d8de", "#25272c", "#eeebe4", "oxford", "solid", "glasses", "Refined pewter shirt finished cleanly for formal celebrations."),
            ("Deep Navy Dress & Slate", "#33435c", "#2b3038", "#ece9e2", "oxford", "solid", "watch", "Classic formal navy paired with dark tailored bottoms."),
            ("Champagne Crisp & Charcoal", "#ece2cf", "#373a42", "#f2eee6", "oxford", "solid", "glasses", "Soft warm champagne cotton suited cleanly to festive dinners."),
            ("Sky Formal Stripe & Midnight", "#d7e3ef", "#293548", "#efece5", "oxford", "stripe", "watch", "Subtle micro-stripe formal collar look."),
            ("Burgundy Evening & Black", "#6e353d", "#24262b", "#eae7e0", "oxford", "solid", "watch", "Deep wine-toned evening shirt with obsidian slim trousers."),
            ("Cloud White & Espresso Suit Tone", "#f5f3ee", "#3d332d", "#eeeae2", "oxford", "solid", "glasses", "Clean formal shirt pairing waiting cleanly for future coat layer."),
        ],
    ),
    (
        "streetwear",
        "Streetwear",
        False,
        [
            ("Drop-Shoulder Ash Hoodie", "#b8b6b0", "#3a424d", "#f5f3ee", "knit", "solid", "none", "Requires oversized hoodie 3D garment mesh (streetwear_hoodie.glb) to preserve silhouette integrity."),
            ("Boxy Graphite Streetwear", "#45484f", "#7f96b0", "#ffffff", "knit", "solid", "headphones", "Requires dropped-shoulder streetwear tee/hoodie GLB."),
            ("Cargo Street Layer", "#6d7563", "#464947", "#f2efe8", "oxford", "solid", "none", "Requires utility cargo + oversized silhouette 3D assets."),
            ("Wash-Black Oversized Set", "#34373d", "#5d6169", "#f4f1ea", "knit", "heather", "earbuds", "Requires baggy streetwear 3D garment geometry."),
            ("Cream Varsity Hoodie", "#ebe3d5", "#3c4a5e", "#f6f4ef", "knit", "solid", "none", "Requires rigged fleece hoodie & cuffs GLB."),
            ("Sage Street Zip Layer", "#9eb39e", "#363b42", "#f3efe8", "knit", "solid", "glasses", "Requires open zip-hoodie layered 3D mesh."),
            ("Mocha Relaxed Street Fit", "#7a6354", "#32353b", "#f4f2ed", "knit", "solid", "none", "Requires oversized boxy garment mesh."),
            ("Dusty Lavender Fleece", "#bfb4d1", "#3e4652", "#f8f6f2", "knit", "solid", "headphones", "Requires 3D fleece pullover geometry."),
        ],
    ),
    (
        "traditional_indian",
        "Traditional Indian",
        False,
        [
            ("Ivory Cotton Kurta & Pyjama", "#f0e7d5", "#eae2d4", "#d9c2a3", "linen", "solid", "none", "Requires dedicated long kurta skirt + churidar/pyjama 3D garment mesh."),
            ("Saffron Silk-Cotton Kurta", "#dfb16b", "#efe8da", "#d4b792", "linen", "solid", "none", "Requires mandarin-collar long kurta 3D geometry."),
            ("Muted Red Handloom Kurta", "#a34a46", "#efe8dc", "#ccb18d", "linen", "heather", "none", "Requires traditional ethnic tunic 3D mesh."),
            ("Mint Chikankari Kurta", "#cce0d5", "#f4f0e6", "#d6bea0", "linen", "microcheck", "none", "Requires embroidered kurta 3D garment asset."),
            ("Indigo Block-Print Kurta", "#466080", "#f0eadf", "#c9b08e", "linen", "microcheck", "none", "Requires block-print kurta 3D garment asset."),
            ("Mustard Haldi Kurta", "#d6a449", "#f5efe4", "#cfa97e", "linen", "solid", "none", "Requires traditional kurta tunic + pyjama 3D mesh."),
            ("Charcoal Pathani Kurta", "#3b3f47", "#434750", "#8a6d52", "linen", "solid", "watch", "Requires collared pathani tunic 3D asset."),
            ("Sandstone Linen Kurta", "#d6c3a5", "#f2ece1", "#bfa382", "linen", "solid", "glasses", "Requires long-hem linen kurta 3D mesh."),
        ],
    ),
    (
        "festive",
        "Festive",
        False,
        [
            ("Ivory & Gold Bandhgala", "#f2eadb", "#efe6d6", "#c8a97e", "linen", "microcheck", "none", "Requires structured bandhgala/Nehru jacket 3D garment mesh."),
            ("Maroon Velvet Nehru Vest", "#732d35", "#f2ece0", "#bfa07a", "linen", "solid", "watch", "Requires sleeveless Nehru vest + kurta 3D asset."),
            ("Emerald Festive Sherwani", "#355e4b", "#f4eee2", "#c7aa82", "linen", "microcheck", "none", "Requires knee-length festive sherwani 3D mesh."),
            ("Royal Navy Festive Set", "#2d3c59", "#efe9dd", "#c4a780", "linen", "solid", "watch", "Requires festive ethnic jacket 3D garment geometry."),
            ("Cream Zari Trim Tunic", "#efe4cf", "#f5f0e6", "#cca878", "linen", "microcheck", "none", "Requires zari collar kurta 3D mesh."),
            ("Blush Silk Celebration", "#e6c3be", "#f5efe6", "#cfb08a", "linen", "solid", "glasses", "Requires festive celebration tunic 3D mesh."),
            ("Saffron Brocade Layer", "#d9a24c", "#f3ede0", "#c29e74", "linen", "microcheck", "none", "Requires textured brocade vest 3D geometry."),
            ("Wine Evening Ethnic Coat", "#5c2b35", "#2c2e33", "#8a6f56", "linen", "solid", "watch", "Requires Indo-western festive jacket 3D asset."),
        ],
    ),
    (
        "sporty",
        "Sporty",
        False,
        [
            ("Breathable Mesh Track Jersey", "#3d5e8a", "#2b3038", "#f4f2ee", "knit", "solid", "watch", "Requires athletic short-sleeve jersey & track pants 3D mesh."),
            ("Charcoal Training Dry-Fit", "#454952", "#26282e", "#e8e8e6", "knit", "heather", "earbuds", "Requires fitted performance crew tee & joggers GLB."),
            ("Mint Running Set", "#8fb8a3", "#363b42", "#f7f5f0", "knit", "solid", "earbuds", "Requires running top & athletic shorts/joggers 3D mesh."),
            ("Crimson Warm-Up Kit", "#9c4347", "#2e3138", "#f2efe8", "knit", "solid", "none", "Requires zip warm-up track jacket & pants GLB."),
            ("Cobalt Court Polo", "#466899", "#e8e6e0", "#ffffff", "knit", "solid", "watch", "Requires short-sleeve sporty polo & athletic lowers 3D mesh."),
            ("Sand Trackside Crew", "#c9b89e", "#383d45", "#f5f3ee", "knit", "heather", "earbuds", "Requires athletic crewneck & track pants GLB."),
            ("Slate Gym Tee & Joggers", "#6d7885", "#2b2f36", "#edeae3", "knit", "heather", "headphones", "Requires short-sleeve gym tee 3D garment mesh."),
            ("Olive Trail Windbreaker", "#6b7a62", "#34373c", "#e8e4da", "knit", "solid", "watch", "Requires technical shell windbreaker 3D mesh."),
        ],
    ),
    (
        "homewear",
        "Relaxed Homewear",
        False,
        [
            ("Cloud Cotton Lounge Tee", "#ebe7df", "#6c737d", "#e3ddd1", "knit", "heather", "none", "Requires soft crewneck tee & relaxed lounge bottoms 3D mesh."),
            ("Oatmeal Sunday Sweatshirt", "#ddd2c0", "#4f5661", "#ebe5d8", "knit", "heather", "glasses", "Requires cozy pullover sweatshirt & joggers GLB."),
            ("Sage Pajama Henley", "#b5c4b1", "#575d66", "#e6e1d8", "knit", "solid", "none", "Requires soft loungewear Henley & cotton lowers 3D mesh."),
            ("Lavender Nightwear Knit", "#cbc2d9", "#4b4e57", "#ece8e0", "knit", "heather", "none", "Requires relaxed evening sweatshirt & pajama trousers GLB."),
            ("Warm Heather Grey Lounge", "#b0b4ba", "#3e424a", "#e8e4dc", "knit", "heather", "headphones", "Requires casual home loungewear 3D garment asset."),
            ("Soft Terracotta Tee Set", "#cf9a88", "#50555e", "#eeeae2", "knit", "solid", "none", "Requires home T-shirt & drawstring pants 3D mesh."),
            ("Slate Tea-Hour Pullover", "#6c7682", "#40444c", "#eae5dc", "knit", "heather", "glasses", "Requires soft knit pullover 3D geometry."),
            ("ivory Cozy Pajama Set", "#f0eae0", "#767d87", "#efe9df", "knit", "solid", "none", "Requires two-piece cotton pajama 3D garment mesh."),
        ],
    ),
    (
        "vacation",
        "Vacation",
        False,
        [
            ("Tropical Botanical Camp Shirt", "#e6dfd1", "#5c7a69", "#f4efe4", "linen", "microcheck", "glasses", "Requires open camp-collar short-sleeve resort shirt & shorts 3D mesh."),
            ("Coastal Sky Resort Linen", "#9cc2db", "#dfd5c3", "#f6f2e8", "linen", "solid", "glasses", "Requires relaxed resort short sleeves & chino shorts GLB."),
            ("Coral Sunset Breeze", "#e39f8d", "#e6dfd1", "#f4f0e6", "linen", "solid", "none", "Requires short-sleeve linen vacation shirt 3D geometry."),
            ("Palm Stripe Cabana Fit", "#dce5da", "#637868", "#f3eee4", "linen", "stripe", "watch", "Requires open-collar beach cabana shirt & shorts 3D asset."),
            ("Sand Dune Holiday Linen", "#dfd0b6", "#586b7d", "#f5f1e8", "linen", "solid", "glasses", "Requires rolled linen sleeves & relaxed shorts 3D mesh."),
            ("Seafoam Boardwalk Shirt", "#b8d6cf", "#cfc4b2", "#f6f2ea", "linen", "solid", "earbuds", "Requires summer vacation 3D garment geometry."),
            ("Citrus Lemon Summer Shirt", "#edd88e", "#5b7694", "#ffffff", "linen", "microcheck", "none", "Requires short-sleeve summer camp shirt 3D mesh."),
            ("Mediterranean Navy Resort", "#3c5473", "#ebe4d6", "#f4f0e8", "linen", "solid", "watch", "Requires tailored resort shorts & open shirt 3D geometry."),
        ],
    ),
]

OUTFITS = []
idx = 0
for cat_id, cat_label, asset_ready, combos in _WARDROBE_SPECS:
    for title, shirt, jeans, shoes, weave, pattern, acc, desc in combos:
        idx += 1
        body = f"[{cat_label}] {desc}"
        OUTFITS.append(
            _item(
                "outfits",
                idx,
                title,
                cat_id,
                body,
                tags=f"outfit,{cat_id},{cat_label},{'ready' if asset_ready else 'planned'}",
                mood="calm" if asset_ready else "happy",
                meta={
                    "outfitId": "signature",
                    "wardrobeCategory": cat_id,
                    "categoryLabel": cat_label,
                    "assetReady": asset_ready,
                    "acc": acc,
                    "shirtTint": shirt,
                    "jeansTint": jeans,
                    "shoesTint": shoes,
                    "weave": weave,
                    "pattern": pattern,
                },
            )
        )


# ------------------------------------------------------------------ 14. ACCESSORIES (105)
_REAL_ACCESSORIES = [
    ("glasses", "optics", "Tortoiseshell Thinker Glasses", "Warm scholar frames tailored for reading thoughts & puzzling mysteries.", "thinking"),
    ("headphones", "audio", "Velvet Lofi Headphones", "Soft ear-cups for unhurried vinyl sessions in Music Corner.", "calm"),
    ("watches", "everyday", "Slim Brass Wristwatch", "Tactile vintage timepiece catching gentle afternoon lamplight.", "chill"),
    ("coffee", "cafe", "Steaming Espresso Mug", "Warm stoneware cup held effortlessly during cozy cafe chatter.", "happy"),
    ("book", "reading", "Cloth-Bound Field Journal", "Ivory ribbon notebook tucked neatly beside your morning companion.", "thoughtful"),
    ("camera", "creative", "Rangefinder Film Camera", "Vintage silver-and-tan snapshot companion for bright skies.", "curious"),
    ("guitar", "music", "Warm Spruce Acoustic", "Rich open chords waiting right on standby for Twilight sway mode.", "excited"),
    ("speaker", "audio", "Retro Ivory Speaker", "Warm matte countertop box pulsing gently with ambient lo-fi tracks.", "happy"),
    ("lamp", "cozy", "Soft Amber Desk Lamp", "Gentle peach-glowing shade anchoring evening study corners.", "caring"),
    ("cap", "outdoor", "Sun-Washed Canvas Cap", "Relaxed weekend shade paired cleanly with garden walks.", "playful"),
    ("none", "minimal", "Zero-Clutter Clean Slate", "Strip back extra props cleanly to appreciate posture and silhouette.", "calm"),
]
_ACC_EDITIONS = ["Classic", "Amber", "Sage", "Monsoon", "Twilight", "Sunlit", "Midnight", "Artisan", "Traveler", "Studio"]

ACCESSORIES = []
for idx in range(1, 106):
    acc_key, cat, base_title, body, mood = _REAL_ACCESSORIES[(idx - 1) % len(_REAL_ACCESSORIES)]
    round_i = (idx - 1) // len(_REAL_ACCESSORIES)
    ed = _ACC_EDITIONS[round_i % len(_ACC_EDITIONS)]
    title = base_title if round_i == 0 else f"{ed} Edition · {base_title}"
    body = body if round_i == 0 else f"[{ed} curation] {body}"
    ACCESSORIES.append(_item("accessories", idx, title, cat, body, tags=f"accessory,{acc_key},{cat}", mood=mood, meta={"acc": acc_key, "mood": mood}))


# ------------------------------------------------------------------ 15. EXPRESSIONS & MOODS (110)
_EXPR_MODES = [
    ("happy", "bright", "Warm Morning Smile", "Soft relaxed cheeks and bright sunlit eyes ready for light company.", "wave"),
    ("calm", "serene", "Unbothered Monsoon Stillness", "Unclenched shoulders, measured breathing, zero nervous fidgeting.", "head_nod"),
    ("goofy", "playful", "Full Silliest Grin", "Eyebrows popped cheerfully up with zero dignified restraint.", "dance_silly"),
    ("caring", "warm", "Gentle Listening Gaze", "Soft compassionate head tilt tuned completely to how your day went.", "thumbs_up"),
    ("mischievous", "playful", "Dry Secret Smirk", "Half-cocked brow signaling an incoming cheeky joke or riddle.", "mocap_cheer"),
    ("thinking", "curious", "Puzzle Solver Chin Tilt", "Concentrated focus weighing three clues at a gentle detective pace.", "think_chin"),
    ("excited", "bright", "Small-Win Celebration", "Bright posture lift cheering loud inside for good sudden news.", "jump_joy"),
    ("sleepy", "cozy", "Cozy Late-Night Blink", "Warm slow lids drifting softly toward early-bedroom lamplight.", "shrug"),
    ("dramatic", "playful", "Theatrical Stage Shock", "Expressive storybook astonishment reserved exclusively for spilled chai.", "clap"),
    ("neutral", "serene", "Grounded Resting Poise", "Natural balanced stance with soft organic weight shift.", "wave"),
]
_EXPR_FLAVORS = ["Sunday", "Cafe", "Rainy-Window", "Golden-Hour", "Chai-Break", "Starlight", "Breezy", "Twilight", "Quiet", "Gentle", "Playful"]

EXPRESSIONS_MOODS = []
for idx in range(1, 111):
    mood_key, cat, base_title, body, clip = _EXPR_MODES[(idx - 1) % len(_EXPR_MODES)]
    round_i = (idx - 1) // len(_EXPR_MODES)
    flav = _EXPR_FLAVORS[round_i % len(_EXPR_FLAVORS)]
    title = base_title if round_i == 0 else f"{flav} {base_title}"
    EXPRESSIONS_MOODS.append(_item("expressions_moods", idx, title, cat, body, tags=f"expression,{mood_key},{cat}", mood=mood_key, meta={"mood": mood_key, "clip": clip}))


# ------------------------------------------------------------------ 16. CHARACTER ACTIONS (110)
_ACTION_CLIPS = [
    ("wave", "greeting", "happy", "Friendly Welcome Wave", "Easy natural elbow arc welcoming you back across the room."),
    ("dance_bounce", "dance", "excited", "Lighthearted Bounce Step", "Clean upbeat knees-and-shoulders bounce lifting sluggish air."),
    ("dance_groove", "dance", "happy", "Smooth Pocket Groove", "Laid-back shoulder sway tuned tightly to twilight instrumentals."),
    ("dance_silly", "dance", "goofy", "Zero-Shame Goofball Shake", "Cheerfully dramatic goofy wiggle guaranteed to crack blank faces."),
    ("sing_sway", "music", "calm", "Quiet Vocalist Sway", "Unhurried slow torso rhythm drifting peacefully beside lyrics."),
    ("clap", "celebrate", "happy", "Warm Encouragement Claps", "Bright crisp applause celebrating every modest personal checkoff."),
    ("thumbs_up", "react", "happy", "Crisp Approval Thumb", "Relaxed confident gesture backing whatever good plan you picked."),
    ("point_forward", "react", "curious", "Curious Look-There Point", "Playful deliberate cue nudging attention right toward a new clue."),
    ("head_nod", "listen", "calm", "Empathetic Patient Nod", "Calm gentle reassurance while listening quietly to longer stories."),
    ("think_chin", "think", "thinking", "Detective Chin Ponder", "Thoughtful slow lean-back weighing tricky quiz hints."),
    ("shrug", "react", "playful", "Easy-Going Shrug", "Soft palms-up smile saying 'honestly, who keeps track of Mondays anyway?'"),
    ("celebrate", "react", "happy", "Warm Victory Cheer", "Bright joyful celebration with loose shoulders—zero stiff robot loops."),
    ("bow", "celebrate", "playful", "Mock Royal Curtain Bow", "Sweeping playful stage bow after crisp comedy punchlines."),
    ("jump_joy", "celebrate", "excited", "Confetti Mini Leap", "Bouncy celebratory hop celebrating huge puzzle victories."),
    ("peek", "playful", "curious", "Playful Curiosity Peek", "Gentle shy head-lean checking whether you brought good snacks."),
]
_ACT_TIMES = ["Morning", "Noon", "Tea-Hour", "Dusk", "Night", "Monsoon", "Sunny", "Weekend"]

CHARACTER_ACTIONS = []
for idx in range(1, 111):
    clip, cat, mood, base_title, body = _ACTION_CLIPS[(idx - 1) % len(_ACTION_CLIPS)]
    round_i = (idx - 1) // len(_ACTION_CLIPS)
    tm = _ACT_TIMES[round_i % len(_ACT_TIMES)]
    title = base_title if round_i == 0 else f"{tm} · {base_title}"
    CHARACTER_ACTIONS.append(_item("character_actions", idx, title, cat, body, tags=f"action,{clip},{cat}", mood=mood, meta={"clip": clip, "mood": mood}))


# ------------------------------------------------------------------ 17. ENVIRONMENT VARIATIONS & THEMES (110)
_ENV_PRESETS = [
    ("room", "Warm Living Room · Sunlit Morning", "Soft cream curtains, oak sideboard textures, and natural morning shadow lines.", "calm"),
    ("room", "Warm Living Room · Amber Lamp Dusk", "Cozy golden table lamp glow washing softly across warm sofa linen.", "caring"),
    ("cafe", "Corner Cafe · Fresh Morning Roast", "Rich walnut espresso counter, clean cream tabletops, and peaceful brass pendant pools.", "happy"),
    ("cafe", "Corner Cafe · Twilight Jazz Corner", "Velvet booth calm paired softly with warm coffee aroma.", "chill"),
    ("garden", "Green Garden · Crisp Meadow Breeze", "Restrained swaying emerald blades under bright clean sunlit skies.", "calm"),
    ("garden", "Green Garden · Afternoon Botanics", "Earthy timber paths beside quiet blooming clover patches.", "inspired"),
    ("rainy", "Rainy Garden · Soft Monsoon Drizzle", "Gentle silver drizzle drifting steadily outside green garden paths.", "thoughtful"),
    ("rainy", "Rainy Garden · Cool Monsoon Porch", "Soft rain mist across slate pebbles inviting slow ginger tea.", "tired"),
]
_ENV_NOTES = [
    "Slow down three notches and enjoy steady light.",
    "Pairs naturally with acoustic ambience in Music Corner.",
    "Built with soft low-motion realism so focus stays effortlessly clear.",
    "Ideal backdrop when unwinding after noisy busy tabs.",
    "Matches warm peach, cream, and sage accents seamlessly.",
]

ENVIRONMENTS_THEMES = []
for idx in range(1, 111):
    env_key, base_title, base_body, mood = _ENV_PRESETS[(idx - 1) % len(_ENV_PRESETS)]
    round_i = (idx - 1) // len(_ENV_PRESETS)
    note = _ENV_NOTES[idx % len(_ENV_NOTES)]
    title = base_title if round_i == 0 else f"{base_title} (Palette {round_i + 1})"
    body = f"{base_body} {note}"
    ENVIRONMENTS_THEMES.append(_item("environments_themes", idx, title, env_key, body, tags=f"environment,{env_key},{mood}", mood=mood, meta={"env": env_key, "mood": mood}))
