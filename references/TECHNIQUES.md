# Manga Techniques

**The complete guide to "how to draw it right"**: storyboarding, layout, how to write prompts, and how to rescue mistakes.
For format and field values, see `FORMAT.md`; for commands, see `CLI.md`; for adult-oriented pages, also read `R18-MANGA.md`.

Compiled from MOSS's official "Manga Generation Techniques," adjusted to this project's capabilities, and supplemented with lessons learned from real rendering.

---

## 0. How to Think Through a Page

Think in this order; don't skip steps. Skipping typically results in "panels laid out but no story" or "story figured out but it can't be drawn."

1. **What this page advances**: one line of story that must add new information
2. **How many panels**: one large with two or three small ones; don't fill the page with equal boxes (see §7)
3. **What to write in `scene`**: `<|background_setting|>` + `<|layout|>` (see §3)
4. **What to write in each panel's `desc`**: three-way division of labor, one thing per panel (see §4)
5. **If the result is wrong**: first ask "can I pin it down with an extra item?", then think about changing words (see §6, §14)

---

## 1. Canvas Size

Canvas size is not fixed; choose by purpose. Both width and height must be multiples of 16; changing the size changes the coordinate range accordingly.

| Use                              | Size                        | Area             | Notes                                          |
| -------------------------------- | --------------------------- | ---------------- | ---------------------------------------------- |
| Quick drafts, single panel with little text | 768 × 1280         | ~1.0MP           | Fast rendering, small text tends to blur        |
| Regular serialized page          | 1024 × 1536                 | ~1.5MP           | Starting point for densely packed dialogue      |
| Text-heavy page                  | 1152 × 1920                 | ~2.2MP           | A dozen or so lines per page; small text stays clear |
| Square / landscape               | 1024 × 1024 / 1536 × 1024   | ~1.0 / 1.6MP     | Single-page illustration, spread                |

**The more text and the smaller the font, the higher you need to push the resolution**—at low resolution the `text` layer gets blurred by VAE decoding.
Leave an 8–16px safe margin on all four sides; only bleed panels extend beyond it. For a spread, create a separate page; lengthening the canvas is not recommended.

---

## 2. Reading Order and Eye Flow

Fixed **right → left, top → bottom**: within the same horizontal band, right first then left, then move down. This line is written into the `summary` automatically; no need to write it by hand.

Arrange the eye's landing points in this order: first panel at the top right → leftward within the same band → next band.

**For consecutive panels, prefer stacking them vertically.** When placed side by side, the model has a high chance of reversing the order; if vertical stacking works, don't use side-by-side.

---

## 3. Structure of the Page Prompt (`scene`)

`scene` is not a casual paragraph of prose but **two sections with structural tags**. The model reads by tags; missing one section is the same as not writing it.

```
<|background_setting|>
If there is no background, state it explicitly: the whole page is plain white paper, no scenery, no walls, no floor.
If there is a background, write the location, time, and light.
<|/background_setting|>
<|layout|>
LAYOUT AND STORY: one sentence per panel; write only "which panel number, where on the page, and what this panel is".
<|/layout|>
```

The Characters list is appended automatically by the compiler—**do not write it by hand**:

```
<|character_list|>
CHARACTERS IN THIS PAGE (each one appears only inside its own box):
- CHARACTER ONE - RIN: …
- CHARACTER TWO - SOUTA: …
<|/character_list|>
```

Key points:

- `layout` **only describes position and content**, one sentence per panel: `PANEL ONE is the large panel across the TOP of the page which showing multiple views of CHARACTER ONE.`
  A character's pose, clothes, and expression are **not written here**—that belongs to the character item
- Don't write the three-part prefixes `SETTING:` / `LAYOUT:` / `STORY:` (old style, deprecated), nor the reading order, nor notes like "who is who"
- Leave `summaryCaption` empty. Filling it disables `layout`, the Characters list, and text lock entirely

### Example: One Page, Two Panels, Dual Viewpoints in One Panel

`proj-m45jin` page 3. The whole page has no background; the top panel holds two viewpoints, the bottom panel is a side view, and the man's upper body breaks out into the panel above.

```jsonc
// scene: two tagged sections, one sentence per panel in layout
"scene": "<|background_setting|>no background at all — the whole page is plain
          white paper, no scenery, no walls, no floor.\n<|/background_setting|>\n
          <|layout|>\nLAYOUT AND STORY: PANEL ONE is the large panel across the TOP
          of the page which showing multiple views of CHARACTER ONE. PANEL TWO is
          the large panel across the BOTTOM of the page which showing a sex by
          CHARACTER ONE AND CHARACTER TWO.\n<|/layout|>"

// panel: only position + what it is, short, lead with tags
{ "type": "panel", "id": "pn_split", "bbox": [8, 8, 888, 748],
  "desc": "PANEL ONE, top large panel, 1girl, multiple views, showing two states
           of CHARACTER - RIN" }

{ "type": "panel", "id": "pn_act", "bbox": [8, 764, 884, 1128],
  "desc": "PANEL TWO, bottom large panel, sex, sex from behind, doggy style,
           side view, full body, 1girl 1boy, nude, motion lines,
           plain white background. the character breaks out of the PANEL TWO." }

// character: one box per position. The two viewpoints in the previous panel = two boxes; do not write left / right
{ "type": "character", "id": "ch_face", "ref": "rin", "bbox": [472, 84, 872, 624],
  "desc": "close-up shot, focus on her face, ahegao, sweat, heavy breathing" }

{ "type": "character", "id": "ch_lower", "ref": "rin", "bbox": [68, 52, 636, 676],
  "desc": "close-up shot, focus on her pussy, cum in pussy, sweat, lower body" }

{ "type": "character", "id": "ch_act", "ref": "rin", "bbox": [24, 636, 736, 1128],
  "desc": "in the PANEL TWO" }

{ "type": "character", "id": "ch_souta", "ref": "souta", "bbox": [412, 548, 880, 1120],
  "desc": "in the PANEL TWO and broken out to the PANEL ONE" }
```

The compiled `summary` looks like this—the Characters list is added by the compiler, automatically including `<|character_list|>`:

```
<|background_setting|>no background at all — …<|/background_setting|>
<|layout|>LAYOUT AND STORY: PANEL ONE is the large panel…<|/layout|>

<|character_list|>
CHARACTERS IN THIS PAGE (each one appears only inside its own box):
- CHARACTER ONE - RIN: …
- CHARACTER TWO - SOUTA: …
<|/character_list|>
```

Note three things:

1. The two viewpoints are separated left/right by `bbox`; **do not write left / right** in the desc
2. A character's desc can be as short as `in the PANEL TWO`—appearance is in the Characters list, and the pose was already given by the earlier box
3. For breaking out, just write `broken out to the PANEL ONE`; how far it extends is determined by `bbox`

### Black-and-White Pages: Don't Write a Single Color Word

When `style` is `mono`, no color words should appear in `scene`, any panel's `desc`, or a character's `look`; replace them with dark/light:

| Don't write                          | Use instead                      |
| ------------------------------------ | -------------------------------- |
| `red armband`, `gold buttons`        | `dark armband`, `bright buttons` |
| `golden afternoon light`, `warm sunset` | `strong backlight`, `steep shadows` |
| `chestnut hair`, `blue eyes`         | `dark hair`, `dark eyes`         |

Words like `black ink` and `white lather` describe value/brightness, so keep them.

---

## 4. The Three-Way Division of `desc`

Nine out of ten problems with a page come from these three sections overlapping.

| Written in        | What to write                                                                 | Don't write                                                                                                     |
| ----------------- | ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `panel.desc`      | `PANEL n` + position + **room, props, light, camera/shot, danbooru tags**       | A character's looks, clothes, expression (**except close-up panels**: only write hands, wrists, skin—panels with no character item) |
| `character.desc`  | One sentence: `CHARACTER ONE - SHION, inside PANEL ONE only, [pose]`            | Appearance (it's in the Characters list), explanatory sentences ("this is her only appearance" will get drawn)   |
| `bubble.desc`     | Position + who speaks: `in the TOP LEFT of PANEL ONE, SPOKEN BY CHARACTER TWO - TOUMA` | Don't repeat the bubble shape; `kind` already gives it                                                          |

Three hard rules:

1. **Describe the same person in only one place.** Writing someone in both `panel.desc` and `character.desc` → the model draws two copies.
   (In real renders, "one panel drawn as three people" and "two men in grey suits" both came from this.)
2. **Positions in the text must match `bbox`.** If desc says `at the LEFT`, the bbox must be in the left half.
3. **Tighten character `bbox` to 150–300px wide**, don't fill the whole panel. Too wide and the model will stuff another person into the empty space.

---

## 5. Numbering and Position

The compiler **does not compute layout**: it doesn't rank panels, decide which panel text falls into, or describe grid positions. All of that is written in `desc`.

### Numbering

- Numbering is mandatory; write English words: `PANEL ONE`, `PANEL TWO`
- Within a page, numbers must be **continuous and non-repeating**; renumber yourself after adding or removing panels
- After the number comes position and orientation; the image content comes last

```
PANEL ONE, the tall panel across the FULL WIDTH at the TOP of the page — a dark study at night…
PANEL TWO, the RIGHT panel of the middle row, to the RIGHT of PANEL THREE — close up of her face…
PANEL THREE, a small inset stuck onto the BOTTOM LEFT corner of PANEL ONE — the corridor outside…
```

### Position

Position doesn't follow a fixed format; `the tall panel across the full width`, `the RIGHT panel of the middle row`,
`a small inset stuck onto the TOP LEFT corner of PANEL ONE` all work. But **which panel number, where it is, and its relation to other panels**
must be readable at a glance.

For two panels side by side, you must write "who is in the right panel, who is in the left panel"; describing only content makes the model easily reverse the order.

### For Multiple Viewpoints, Don't Write left / right

- To put two viewpoints in one panel, don't rely on text saying left/right; rely on **the positions of two character items**: one box on the left half, one on the right half
- Writing `left` / `right` instead tends to conflict with "side-by-side panel left/right" and "break-out direction"; the model can't tell whether you mean left/right within a panel or on the page
- Position is always determined by `bbox`; text only describes what's inside the box

---

## 6. Add an Item First, Then Change Words

When a page comes out wrong, nine times out of ten it's not a lack of words but a **lack of items**.

- **Split boxes when there are many people**: when the image has more than two people with fixed positions, give each person a `character` item.
  After that, the `panel` desc only describes the background and the gist; all character details go to the character items
- **Keep `panel.desc` short**, use danbooru tags wherever possible: `1girl 1boy, nude, doggy style, side view, motion lines`
- **If it keeps coming out wrong, first ask "can I pin it down with an extra item?"** rather than making the prompt longer and more convoluted.
  The model can't parse subordinate relationships in long sentences; it just grabs a few words and scatters them
- Repeated mistakes in the same spot mean a missing item, not a lack of words

The flip side of this rule: **a longer prompt ≠ more accurate drawing**. Once the number of things to control passes a threshold, split it into a second `character` item.

---

## 7. Layout

### Panel Shapes and Uses

| Shape      | Value                     | Use                                                                       |
| ---------- | ------------------------- | ------------------------------------------------------------------------- |
| Rectangle  | `rect`                    | Main storytelling workhorse                                               |
| Bleed      | `bleed-*`                 | Impact, full-bleed. **Characters run to the paper edge**, automatically no border |
| Slant      | `slant-top` `slant-side`  | Speed, staggered feel; one or two per page                                 |
| Circle     | `circle`                  | Flashbacks, spotlight, close-up frames                                     |
| Borderless | `frame: none`             | The image divides itself; panels separated by content and whitespace      |

**Don't fill the page with equal boxes.** A page of same-sized rectangles is the most typical mediocre layout; go either large or small, make the size difference pronounced, and insert a horizontal band or a slant here and there.

### Bleed

Bleed panels can extend beyond the canvas, with characters filling three edges—the main way to achieve "one big image per page". Use `bleed-all` for full-bleed pages.

### Breaking the Frame

Breaking the frame = **a character pressing into the neighboring panel**: push his `bbox` 100–220px past his own panel's border into the adjacent panel's image,
and write a phrase like `broken out to the PANEL ONE` in `desc`; the model will draw his body over the neighboring panel, with the border passing behind him.

Prerequisite: the neighboring panel is **the same scene**. Hair, legs, arms, shoulders and back all work.

```jsonc
// Top panel 8–748, character starts at 548 → 216px past the border, pressing into the panel above
{ "type": "character", "id": "ch_souta", "ref": "souta", "bbox": [412, 548, 880, 1120],
  "desc": "in the PANEL TWO and broken out to the PANEL ONE" }
```

### Put the Title in Whitespace

Place a `native` item with the title text in whitespace at the top or a slanted corner of the page (`Ornate stylized manga title logo in bold typography`)—more reliable than letting the model find a place to stuff text.

### Hard Rules for Multi-Panel Pages

The most typical failures when breaking these rules are "an extra head" and "a character crossing panels":

1. **Use native items for close-up details**: write enlarged panels of eyes, lips, hands, clothing folds, signs as `native` (`label: text` or `label: object`),
   and start `caption` with `Extreme close-up inset showing ONLY the …`. Any `label: character` panel will be treated as "draw a person here",
   and an extra head will grow in the close-up panel
2. **Two people, two boxes**: split two people in one panel into two `character` items, leave a 30–140px gap between the X values of the two `bbox`es,
   and write `standing far apart on opposite ends of the panel` in `desc`; putting them in one box draws them shoulder to shoulder
3. **Align the top edges of side-by-side panels**: for two panels side by side, give `bbox` `y1` the same value; otherwise half of one panel's character will cross into the adjacent panel
4. **Use waist-up shots for small panels**: on a page with 6–7 panels, write `waist-up medium shot` or `thigh-up medium shot` in small panels' `desc`,
   not `full body`, otherwise the character is squashed into a four-heads-tall figure
5. **Make characters large enough**: characters fill 70–90% of the main panel, camera tight on the face/upper body/detail.
   Full-body medium/long shots are reserved only for the "establishing location" panel

---

## 8. Pacing

1. **Set pacing before content**: dense panels = fast pacing, sparse panels = slow pacing; leave one or two pauses per page
2. **Eye flow** is guided by characters' gaze, bubble positions, and body orientation
3. **Put "what happens" on the right and "the reaction" on the left**, matching Japanese manga reading habits
4. **Use slants and trapezoids only as accents**, one or two per page
5. **Don't be stingy with words, don't speak in riddles, don't indulge in artsy obscurity.** The story must be conveyed clearly through narration,
   dialogue, and storyboarding—a first-time reader of this manga must be able to understand it. "Suggestion" and "leaving blanks" don't read
   in a single-page manga; that's a luxury of long serialized works
6. **Every page must add information**: after a page, the reader must learn at least one new fact. Several pages repeating the same state = padding

---

## 9. Word Order: Light Before Objects

The text encoder is one-way: **words written later cannot affect words written earlier**.

Within the same `desc`, pin down the lighting and color temperature up front so that later clothing and skin shift accordingly. Conversely, if you write
`white shirt` first and only add `lit only by a green neon tube` at the end, only the tube turns green while the shirt and face stay warm white and flatly lit.

So write in this order:

1. **Camera and light**: `low-angle shot in a dim corridor, lit only by one cool green fluorescent tube`
2. **Characters and environment**: who, wearing what, what the room looks like
3. **Action and expression**: what's happening in this panel
4. **Closing constraints**: put negative sentences like `no text other than the given lettering` last

With multiple characters on one page there's a knock-on effect: **the character described first sets the tone for everyone after them** (ethnicity and bone structure,
apparent age, overall color palette). So write the protagonist first, and start the second character with contrasting traits to cut it off:

```
In sharp contrast, the girl on the right has NO glasses and spotless skin with zero freckles.
```

The page's `summary` works the same way: art style → panel count → text lock → `scene` → Characters list; don't shuffle the order.

---

## 10. Notes in Chinese (`note`)

- Write each item's `note` in **Chinese**, one sentence explaining "what this panel is doing": who is doing what, the panel's role, key props
- `note` **does not go into the prompt**; it's for humans only, and the canvas displays it preferentially. Panels without a note get filled with the English prompt, which the user can't make sense of
- When the user gives feedback, **first update the `note` so they can understand, then change the specific imagery in `desc`**
- Only fill `caption` when you need to take full control of a panel's prompt (filling it makes all other fields give way; you must spell out the border and art style yourself, see `FORMAT.md`)

---

## 11. Character Consistency

Only the protagonist needs cross-page consistency, so **create a Characters entry only for the protagonist** (`manga character add`); write passersby and background
characters directly in each panel's `desc`; there's no need to create a character for them.

### Iron Rule: Any Attribute Not Pinned Down Gets Rerolled Every Time

Leaving freedom means leaving inconsistency. When investigating "the same person drawn differently", **the first step is to list the variables and pin each one down—not to add adjectives**.

- Eye color not written → grey this time, blue next time
- Writing only `long` without a length → shoulder-length one time, waist-length the next
- Writing only "grey coat" for clothing, with no open/closed state or length → a different cut every time

### For the Same Attribute, Tags Are More Reliable Than Long Sentences

The model weights booru tags; it doesn't read measurements embedded in long sentences:

| To express               | Don't write                              | Write                              |
| ------------------------ | ---------------------------------------- | ---------------------------------- |
| Hair down to the waist   | `hair reaching the middle of her back`   | `long hair` / `very long hair`     |
| Short shoulder-length hair | `hair cut just below her ears`         | `bob cut`                          |
| Eye color                | `her eyes were a cool grey`              | `grey eyes`                        |
| Frayed trouser hem       | `the hem was frayed and uneven`          | `frayed hem`                       |

### Recommended Approach: Slots + Tags Pinned Down

Structure the Characters entry by body part, **one defining sentence per section + tags for that part**, writing only visible things.
Split a person into two sections: **the base `look` holds only invariants**, **the `Clothes` section becomes its own variant**.

```text
Base look (never changes; only one per person)
[age]-year-old woman.
Hair: long hair, straight hair, silver hair, blunt bangs - centre part, past the waist.
Eyes: narrow eyes, grey eyes, thin eyebrows.
Skin: pale skin, mole under eye.
Body: slim waist, large breasts, long legs.

Variant look (one per outfit/state; write only the differences)
Clothes: grey zip hoodie worn open (open hoodie), white ribbed camisole (white camisole),
         short denim shorts with a frayed hem (denim shorts, frayed hem). barefoot.
```

- **Must pin down (base)**: hair length and bangs (`long hair` / `very long hair` / `bob cut` / `blunt bangs`), eye color (`grey eyes`),
  body type (`slim waist` / `large breasts` / `long legs`)
- **Must pin down (variant)**: the item name and state of every piece of clothing (`open hoodie` / `denim shorts` / `frayed hem` / `barefoot`);
  make one variant each for nudity, uniform, sleepwear, and childhood clothes
- **Add 1–2 identifying marks**: a mole (`mole under eye`), `ahoge`, a fixed hair accessory, glasses, earrings, a scar.
  These are the only things that let you recognize "the same person" at a glance—**the face changes with a different seed, but moles and hair accessories don't**
- **Pure tags are the most stable**, at the cost of body type drifting toward the tag's average (more pin-up, more like a character sheet).
  So use the form above: tags handle accuracy, sentences only serve as glue
- **Don't write**: personality, vibe, smell, others' judgments (`her smile is professional and empty`, `she smells like cigarettes`).
  They consume weight but produce no pixels, and dilute the pinned-down details. To convey personality, put it in dialogue

**Why clothes must be pushed down into variants**: if clothes are in the base `look`, every outfit change requires editing the whole character (all pages change with it),
or creating a new character—so the same person ends up with two sets of hair and features, and the face starts drifting. Once pushed down, there's always only one base;
changing clothes just switches a variant, a single selection in the character box.

Restating per panel: a character item's `desc` only writes position and pose (`inside PANEL ONE only, kneeling`);
don't repeat appearance—the Characters list already carries it into the `summary` automatically.

### Hairstyle: The Most Stable Anchor (with a Tag Glossary)

Clothes change, expressions change, camera angles change—**only the hairstyle doesn't**—it's the model's most reliable basis for judging "this is the same person". So:

1. In `look`, fix **2–3 tags**: length + style + one quirk (bangs / ahoge / hair accessory), then use **the exact same literal string** on every page.
   Writing `ponytail` as `side ponytail`, or `twin braids` as `braid`, is a different person in the model's eyes.
2. Don't rewrite the hairstyle in `character.desc` (write appearance only once). Only write it if it actually changes in this panel (wet hair, windblown, tied up);
   for frequent hairstyle changes (ponytail/hair down) create a variant; for a one-off exception, set the character box's "character info position" to
   `Current Item` (or `Add to Both`), and appearance will be spliced into this panel automatically.
3. Long hair tends to muddy the image: `hair behind ear`, `hair over shoulder`, `hair pulled back` preserve the face without blocking action.
   `hair up` is **a hairstyle change**, not "push the hair back".
4. Face-covering tags (`hair over eyes`, `hair over face`, `bangs pinned back`) are only for close-ups; using them in a front-facing panel makes the person unrecognizable.
5. For messy/sweaty hair use `disheveled hair`, `hair undone`; once tied up (`hair up`, `ponytail`) it's a different character.

Common combinations—copy verbatim (don't change the literals except the word order):

| Character concept          | Hairstyle string in `look`                                      |
| -------------------------- | --------------------------------------------------------------- |
| Long straight black hair   | `long straight hair, side blunt bangs, hair behind ear`          |
| High ponytail, sporty type | `high ponytail, side swept bangs, sidelocks`                     |
| Twin tails                 | `high twintails, air bangs, hair between eyes`                   |
| Hair down                  | `hair down, centre parting bangs, hair over shoulder`            |
| Updo                       | `chignon, swept bangs, hair behind ear`                          |

#### Hairstyle Tag Glossary

The complete set of 131 tags (grouped by use + A–Z index + alias comparison) is in **`references/HAIR.md`**—go there when choosing a hairstyle;
common groups can be copied directly:

| Use                        | Tags                                                                                                         |
| -------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Length and basic shape     | `long hair` `medium hair` `short hair` `hair down` `hair up` `hair pulled back` `hime cut`                    |
| Ponytail / twin tails      | `ponytail` `high ponytail` `side ponytail` `twintails` `high twintails` `pigtails`                            |
| Braids / updos             | `braid` `twin braids` `french braid` `hair bun` `double buns` `topknot` `chignon` `updo`                       |
| Bangs                      | `bangs` `blunt bangs` `side swept bangs` `asymmetric bangs` `centre parting bangs` `air bangs`                 |
| Texture                    | `straight hair` `wavy hair` `curly hair` `fluffy hair` `drill hair` `perm` `disheveled hair`                   |
| Sideburns and details      | `sidelocks` `hair behind ear` `hair over shoulder` `ahoge` `hair between eyes` `stray hair`                   |

The same style often has aliases in the glossary (`ponytail` / `pony tail`, `twin braids` / `twin drills`);
**use only one spelling per person**—mixing aliases is the most common cause of "one person drawn as two".

### Three Counterintuitive Lessons

1. **Negative clothing descriptions backfire.** Write `NO white collar` and the model draws a white collar.
   To exclude something, **state positively what it should be** (`plain black high-necked dress`), or put the distinguishing trait into the character item as a positive description.
2. **The order of the Characters list causes bleed-over.** The first described character sets the tone for the whole scene, and later characters tend to be drawn like it
   (real renders have shown "maid outfit bleeding onto the protagonist"). Put the protagonist first, and start others with `In sharp contrast, …` to cut it off.
3. **Write names in romaji only.** Chinese characters in the prompt get treated by the model as "text to be drawn in the image" (like lettering on armbands or boxes).
   But **in dialogue, names must be in Chinese**—that's text for humans to read.

### Things You Can't Control

| Trying to control                                  | Result                                                                    |
| -------------------------------------------------- | ------------------------------------------------------------------------- |
| Sleeves rolled up to the elbow (`sleeves rolled up`) | Ineffective; always drawn as long sleeves                                  |
| Controlling fit with degree words like `oversized` | Unreliable, hit or miss                                                   |
| Distinguishing characters by face shape or art style | Ineffective; must use hard markers like moles or hair accessories          |

If the same image keeps coming out wrong, first suspect "this attribute was omitted" before adding adjectives. See §14 "Troubleshooting".

---

## 12. Text

### Dialogue

- Colloquial; allow ellipses, heart symbols, and broken sentences: "I can't take it... don't push there anymore..."
- Convey information in one line; don't fear length, but if it's too long use line breaks to split it into short clauses and improve generation success:
  "Hand me the towel,\nyour hair is so wet,\nyou'll catch another cold tomorrow."
- Convey emotion through **punctuation**, not adjectives
- Don't write font-size info like "12px"—it's meaningless; control text size directly through the bubble size

### Bubble Shape and Size

| Item          | Value                                                                                          |
| ------------- | ---------------------------------------------------------------------------------------------- |
| Bubble `bbox` | 80–100 wide, 150–300 tall, **narrow and tall**; laying it horizontally will cover the main subject |

Vertical is the default (page `vertical: true`); only in-image phone screens and book pages are horizontal. In vertical text, numbers must be written as Chinese characters;
see `FORMAT.md` "Limitations of Vertical Text".

### Bubble Position and Tail

**A tail pointing at the wrong person is the most frequent failure**, almost always one of these two things:

1. **The speaker isn't in the image, but a tailed bubble was used.** The model attaches the tail to the nearest head.
   → For off-screen voice, always use `kind: speech-notail` (the wording already includes `no tail, no point`), and write clearly in `desc` who is speaking
2. **The bubble is too close to someone else's head.** Keep the bubble `bbox` at least 80px from **other people's heads** and 20–40px from its speaker's own head;
   too close gives the model a false target

For inner thoughts there's a third rule: **the thinker must be in this panel**. A `thought` bubble points to its owner via a string of small dots;
if the person isn't in the image there's no target, and the dots will connect to someone else's temple.

### Text Inside the Image

- Phone screens, book pages → use `native` and explicitly write `HORIZONTAL lettering`

---

## 13. Edit or Regenerate

When an edit model is configured (`config.edit.name`), fix small flaws on a page with `manga edit` instead of regenerating the whole page.
**The edit model redraws from the original image and only makes changes that "don't alter the major layout"**—touching the composition will drag panel borders, bubbles, and dialogue off together.

| Edit it                                                     | Don't edit it (re-`render`)                                      |
| ----------------------------------------------------------- | --------------------------------------------------------------- |
| Bubble tail points at the wrong person, extra tail          | Change camera/shot/angle/framing                                  |
| An extra finger or an extra hand                            | Change person, face, or outfit into someone else                |
| Blurred dialogue, a wrong character written                 | Change storyboard panel count, move panels, change composition  |
| Remove an object from the image                             | Major pose change, add a character                               |
| Convert from color to black-and-white                        | Redraw the whole page                                           |

```bash
node manga.mjs edit --page 1 --prompt "Remove the tail from the top-left bubble"
```

- **Put everything to change in one sentence**: describe multiple flaws in a single edit ("remove the tail from the top-left bubble, and remove the extra hand in panel three")
- **Mask when you can**: in the web UI, click "Edit" and use the rectangle / circle / brush to mark the area to change (undoable); the model only changes inside the mask;
  with no mask the whole page is fair game, and other areas tend to get changed along the way
- **Edit from the rendered version when possible**: editing uses "the currently adopted version" as its reference image (an edited version works too), but continuing to edit on
  already-edited images makes panel lines and image quality drift little by little; the dialog says "vXXX is recommended for editing, multiple edits may cause image drift"—follow it
- Be precise about location: "the top-left bubble", "the hand on the right of panel three", "her coat in panel two"
- If an edit goes wrong, don't force-fix it: switch back to the previous version in History, or `render` again

---

## 14. Troubleshooting

When the output is wrong, work backwards through this table to find the cause.

| Symptom                                                          | Cause                                                                            | Fix                                                                     |
| ---------------------------------------------------------------- | -------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| One panel drawn as three people / an extra person                | The same person written in both `panel.desc` and `character.desc`                 | Keep only the character item for the person; panel writes only the room   |
| Half of a character crosses into the neighboring panel            | Side-by-side panels have different `y1`, or bbox extends past its own panel       | Align `y1`, tighten bbox                                                  |
| An extra head grows in a close-up panel                          | The enlarged panel uses `character`                                               | Switch to `native` + `Extreme close-up inset showing ONLY …`              |
| Bubble tail connects to someone else's head                       | Bubble too close to another head / tailed bubble used while the speaker is off-screen | Keep 80px away; use `speech-notail` for off-screen voice                  |
| A thought bubble connects to someone else                        | The thinker isn't in this panel                                                   | Put their head in this panel                                             |
| Clothing bleeds onto another character                            | Negative description (`NO …`) backfires, or Characters list order bleeds over     | Use positive description; put distinguishing traits in the character item |
| The same person drawn differently every time (hair length, eye color changes) | Attribute not pinned down in the Characters list, or only vague natural language used | Pin down with tags per §11 and add an identifying mark                    |
| Character becomes four heads tall                                 | A small panel wrote `full body`                                                    | Change to `waist-up medium shot`                                          |
| A frame break shoots onto blank paper, wasting layout             | No neighboring panel in the break direction                                       | Change it to press into the adjacent panel (same scene)                   |
| Random English/Chinese characters appear in the image             | Meta sentences in `desc` ("this is her character box"), or the poster allows text | Delete explanatory text; write NO text or lettering for posters          |
| The prompt keeps getting longer but the output is still wrong     | Not enough items                                                                  | Add a character item to pin the position (§6)                             |
| The same error keeps appearing in one image                       | Seed / subordinate relationship in the prompt misread                             | Change `--seed` first to rule out chance, then locate it using the table above |
| Set to black-and-white but the output is color                    | Color words slipped into `scene` / `desc` / character `look` (red, gold, chestnut…) | Leave none; replace all with dark/light (§3 "Black-and-white pages")      |
| Blurred text, garbled vertical text                               | Resolution too low, or Arabic numerals used in vertical text                      | Increase canvas size; write numbers as Chinese characters                 |

If you still can't find the cause, read the output of `node manga.mjs compile --page N`—the text actually sent to the model is often completely different from what you think.
