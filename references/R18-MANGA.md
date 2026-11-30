# R18 Manga: Storyboard and Prompt Handbook

This covers how to make **adult-oriented** pages. For the general format see `FORMAT.md`, and for general layout see `TECHNIQUES.md`.
We only cover three things here: **how to lay out a page, how to position characters, and how to write prompts**.

---

## 2. Panel Shapes: Six Types, Each with Its Own Use

| Shape                 | Purpose                                       | Prompt                                                                          |
| --------------------- | --------------------------------------------- | ------------------------------------------------------------------------------- |
| Plain rectangle       | Main narrative workhorse                      | `rectangular panel with straight edges`                                         |
| Bleed `bleed-*`       | Impact, full-bleed                            | `panel bleeding off the edge of the page, no border`                            |
| Broken frame (character crossing boundaries) | Emphasize the character        | See below                                                                       |
| Borderless `frame: none` | The artwork divides itself                 | `no border, artwork fills the panel edge to edge`                               |
| Slanted `slant-*`     | Speed, staggered arrangement                  | `panel with a slanted top edge cutting diagonally`                              |
| Character overlay     | The character is not inside any panel, drawn directly on top of all panels | One LARGE figure of S is drawn ON TOP of the panels, overlapping their borders. |

### How to Break the Frame

Breaking the frame = **a character pressing into the neighboring panel**, not a panel bleed, and not bursting onto blank paper (that part of the page has no content to begin with).
Write it as a separate `character` item, with the `bbox` deliberately crossing the panel line by 100–220px:

```jsonc
{
    "type": "character",
    "ref": "rin",
    "bbox": [300, 176, 700, 812], // starts at 176 in the upper panel; this box presses into the panel above
    "desc": "CHARACTER ONE - RIN, inside PANEL TWO and broken out to the PANEL ONE, her hair and shoulder painted on top of the panel above",
}
```

1–2 spots like this per page is enough; too many and the image falls apart. For general rules see `TECHNIQUES.md`, "Breaking the Frame".

---

## 3. Inset Panels

### What They're For

- Use 1: **a window into a second time/place**, not a magnifying glass. Anything already present in the main image (genitals, cleavage, hands, thighs) **should not get another close-up in an inset**—that panel just wastes space. Examples: 1. The main image shows a sex scene about to climax; the inset can show the aftermath, a close-up of the pussy. 2. The main image shows a girl from behind; the inset can give a front view.
- A page doesn't have to use a conventional layout; it can have one large image filling the page as a background. In that case, insets can serve as regular panels to advance the story. You can even have a run of two to four insets telling the story.
- Don't skimp on inset size—too small and they're pointless. You can have one or two insets paired with a large image that fills the page horizontally or vertically, and use "break OUT past the panel border and overlap the upper right inset" to make the character in the large panel break out into the inset, keeping the big panel's character from being covered up.

### How to Write It

```jsonc
{
    "type": "panel",
    "bbox": [624, 120, 880, 520],
    "frame": "thick",
    "desc": "PANEL TWO, a small inset panel lying on top of PANEL ONE at its upper right, framed by a thin black border. ",
}
```

Three key points:

2. **Don't skimp on size**: 256×350 minimum, can be larger; one panel can hold a dialogue bubble, just like a regular panel

## 4. Dual Views in One Panel: Two Camera Angles in a Single Panel

This is common in sex scenes: showing both "body" and "face", or an "insertion close-up", in one panel doubles the information and saves a panel.

```
shown in TWO views that share one single frame, no dividing line between them: the FIRST view is a close-up on her ahegao face; the SECOND view is a close-up on her crotch with the penis inserted, wet, dripping, no face in it. PLAIN DARK BACKGROUND with no background detail at all.
```

---

## 5. Composition: Big Characters, Empty Background

### Character Proportion

- Main panels: characters fill the frame, **70–90%**
- Keep the camera on the face/upper body/body parts; avoid medium full-body shots
- Full-body long shots only appear in the one panel that "establishes the location"
- Focus on what the viewer wants to see. If this is a pornographic manga, what the viewer wants is the heroine! Arrange as many shots of the heroine as possible; the male lead can be handled with over-the-shoulder views and off-screen presence. Make good use of large panels, character overlays, and frame-breaking to increase the heroine's share of the image!

### Background Whitespace

For character panels always write:

```
PLAIN WHITE BACKGROUND with no background detail at all
```

Leave only **one panel** per page to draw the full environment (room, hallway, rainy street); everything else stays empty. This panel usually goes at the top of the page as an anchor.

### Camera/Shots

| Situation         | How to Write                                                                |
| ----------------- | --------------------------------------------------------------------------- |
| Two-person action | `camera: medium` + `side view, full body` in desc (both fully in frame)    |
| Single-person expression | `camera: close` + `upper body` in desc                                 |
| Genital close-up  | `camera: xclose` + `no faces` in desc                                       |
| **Don't**         | Use `xclose` in small panels (below 376px it will inevitably turn to mush) |

At most one `xclose` per page.

**How extra tags map to composition** (for meanings see §9.4):

| Desired Effect                 | Tag to Add                               |
| ------------------------------ | ---------------------------------------- |
| Closer, more oppressive        | `upper body`, `feet out of frame`        |
| Three-quarter body             | `cowboy shot`                            |
| Low-angle sense of pressure    | `from below`                             |
| Shaky, unsteady                | `dutch angle`                            |
| Backlit silhouette             | `backlighting`, `see-through silhouette` |

To get a tighter composition, **use `camera: xclose` directly**—don't expect adding a `close-up` tag to get you there.

---

## 6. Text: Vertical, Small, Filled In

| Item            | Value                                                                     |
| --------------- | ------------------------------------------------------------------------- |
| Formatting      | **All vertical** (both dialogue and narration); only phones/book pages within the image are horizontal |
| Narration       | Thin white box with a fine border, vertical, hugging the edge of the image |
| Font size       | Dialogue 14–16, narration 13                                              |
| Speech bubble   | Width 80–100, height 150–300, **narrow and tall**, don't spread it horizontally |
| Dialogue length | **15–25 characters**, 3–5 per page                                        |
| Sound effects   | Size 34–52, handwritten style, overlaid on the body, may bleed            |
| In-image text   | Phone screens, book pages → horizontal, use `native text` and specify `HORIZONTAL lettering` |

### How to Write Dialogue

- Colloquial; ellipses, heart symbols, and broken sentences are fine: "I can't take it... don't keep thrusting there..."
- Convey information in a single line; don't be afraid of length: "Hand me the towel, my hair's so wet, I'll catch a cold again tomorrow."
- Convey emotion through **punctuation**, not adjectives

### Sound Effects Are Graphics

The `sfx` bbox goes directly over the action area; crossing panels is allowed.

---

## 7. Characters: Describe Appearance Once, Each Panel Describes Only Itself

1. Register the character in the project (`name` must follow the format `Character N - Name`; the summary's Characters block relies on this to parse it).
   **The base `look` only covers face, eyes, hair, skin tone, and body type**; put clothing, nudity, and age stages into variants—
   don't create two characters for the same person just because of "clothed vs. unclothed", or you'll end up with two copies of the hair and facial features and the face will start to drift:

```bash
manga character add --id rin --name "CHARACTER ONE - RIN" --look "18, long straight black hair, pale skin, large breasts"
manga character variant set --id rin --variant nude --name NUDE --note "naked" --look "completely nude"
manga character variant set --id rin --variant home --name HOME --note "at home" --look "an oversized white t-shirt"
```

2. Put a `character` item on the page and **write out the `desc` in full** (number + name + position + pose); if you don't write it, nothing renders;
   if there are variants, pick one with `variant`:

```jsonc
{
    "type": "character",
    "ref": "rin",
    "variant": "nude",
    "bbox": [180, 160, 780, 1130],
    "desc": "CHARACTER ONE - RIN (NUDE), inside PANEL ONE only, kneeling on the bed, back to the camera",
}
```

3. **Division of labor**:
    - `panel.desc` only covers scene, lighting, composition, camera, and tags—**do not describe the character's looks, clothes, or expression**
    - `character.desc` covers position + this panel's pose and state: turned away, occluded, expression, action
    - Nudity, injuries, or costume changes across the whole page: **create a variant first** (`manga character variant set --id rin --variant nude --look "completely naked"`), select it on the character box and the appearance comes from the Characters list. For a one-off case affecting a single shot, set the character box's "Character Info Placement" to `Current Item` (or `Both`), and the appearance is automatically merged into that panel; the `desc` only covers the pose and this special case

4. Write names **in romaji only**. Chinese characters in a prompt will be treated by the model as "text to be drawn in the image" (like on an armband or appearing on a box).
   In dialogue, still use Chinese when addressing someone by name.

---

## 8. Choreographing Sex Scenes

Foreplay → main act → variation (change position/location) → reaction close-up.

### Position Vocabulary (write as tags directly; full tag list in §9.4)

| Position            | Tags to Use                                       |
| ------------------- | ------------------------------------------------- |
| Missionary          | `missionary` ※                                    |
| Cowgirl             | `cowgirl position` + `girl on top` + `straddling` |
| Reverse cowgirl     | `reverse cowgirl position` ※                      |
| Doggy style         | `sex from behind` + `doggystyle`                  |
| Standing            | `standing sex` + `leg up`                         |
| Pressed onto the bed | `prone bone` ※ / `mating press` ※                 |
| Paizuri             | `paizuri` + `breasts squeezed together`           |
| Oral sex            | `oral` + `fellatio`                               |
| Hand / fingers      | `handjob` / `fingering`                           |
| Female ejaculation  | `female ejaculation` ※                            |
| Creampie            | `creampie` + `cum in pussy` + `cum overflow` ※    |

Also write `uncensored` ※ `nude` `completely nude` alongside them.

### Make Each Scene Different

Don't let every scene follow the same sequence (oral first, then the main act ×4 is the most cliché): switch who's in charge, change the pacing, vary the aftercare reaction; let the story decide the arrangement rather than following a fixed template.

### Bodily Fluids and Emotion

`sweat` `shiny skin` `saliva` `drooling` `tears` `blush` `heavy breathing` — add them when appropriate;
for the expression layer use `ahegao` `tongue out` `half-closed eyes` `rolling eyes`; for heart symbols use `heart-shaped pupils` ※.
But **let only one emotion take center stage per page**.

---

## 9. Tag List: How to Tag Pornographic Images

### 9.2 The Skeleton of a Prompt

The tag order for the 46 entries generally follows this line (a few start with `breasts` or `penis`, but follow the same trajectory):

| #   | What Goes Here | Example                                                      |
| --- | -------------- | ------------------------------------------------------------ |
| 1   | Number of people | `1girl` `1boy` `2girls` `multiple boys`                    |
| 2   | Relationship | `hetero` `yuri` `solo` `solo focus` `faceless male`           |
| 3   | Action | `sex` `oral` `fellatio` `paizuri` `masturbation`              |
| 4   | Nudity | `nude` `completely nude` `bottomless` `clothed sex`           |
| 5   | Body | `breasts` `large breasts` `navel` `stomach` `collarbone`      |
| 6   | Expression | `blush` `open mouth` `half-closed eyes` `tongue out`         |
| 7   | Bodily fluids | `sweat` `saliva` `cum` `cum in pussy`                        |
| 8   | Camera | `pov` `from below` `cowboy shot` `upper body`                 |
| 9   | Background | `white background` `indoors` `on bed`                        |

Put together, they form a complete prompt that will produce an image:

```text
1girl, 1boy, hetero, sex, vaginal, completely nude,
large breasts, navel, stomach, collarbone,
blush, half-closed eyes, open mouth, tongue out,
sweat, saliva, pussy juice, cum in pussy,
pov, from below, cowboy shot,
white background, simple background
```

### 9.4 Tag List (by Use)

#### Main Act

| tag                                                  | English          | Pair With                                       |
| ---------------------------------------------------- | ---------------- | ----------------------------------------------- |
| `sex` + `vaginal`                                    | Actual penetration | Must appear as a pair                         |
| `sex from behind` + `doggystyle`                     | Doggy style      | Add `all fours` `bent over` `looking back`      |
| `cowgirl position` + `girl on top` + `straddling`    | Girl on top      | Tag all three together for reliability          |
| `standing sex`                                       | Standing         | Add `standing` `leg up`                         |
| `oral` + `fellatio`                                  | Oral sex         | Add `licking penis` `testicles` `cum in mouth`  |
| `paizuri`                                            | Paizuri          | Add `breasts squeezed together`                 |
| `handjob` `double handjob`                           | Handjob          |                                                 |
| `masturbation` + `female masturbation` + `fingering` | Masturbation     |                                                 |
| `missionary` ※                                       | Missionary       |                                                 |
| `cunnilingus` ※                                      | Licking          |                                                 |
| `gangbang` `group sex` `multiple penises`            | Multiple people  | Pair with `3boys` `4boys`                       |

#### Body

| tag                                                                                                | English / Note                                       |
| -------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| `breasts` + `small breasts` / `medium breasts` / `large breasts` / `huge breasts`                  | Tag `breasts` first, then the size                   |
| `navel` `stomach` `collarbone` `thighs`                                                            | **Required in any panel with a torso**, otherwise it gets drawn as a single flat slab |
| `cleavage` `underboob` `breasts out` `covered nipples` `bouncing breasts` `nipple tweak` `armpits` | Chest state                                          |
| `pussy` `anus` `puckered anus` `cleft of venus` `spread pussy` `presenting`                        | Private parts                                        |
| `penis` `testicles` `erection` `veiny penis` `large penis`                                         | Private parts                                        |
| `flat chest` `curvy` ※ `plump` ※ `wide hips` ※ `thick thighs`                                      | Body type                                            |
| `mole` `mole under eye` `mole on breast`                                                           | Mole — use as a consistent character feature         |

#### Expression

| tag                                                                                | English / Note                                      |
| ---------------------------------------------------------------------------------- | --------------------------------------------------- |
| `blush` `nose blush`                                                               | Blushing                                            |
| `open mouth` `closed mouth` `parted lips`                                          | Mouth                                               |
| `tongue` `tongue out` `:o` `:d` `@_@`                                              | Tongue / emoticons; `:o` `:d` are highly effective, don't be afraid to use them |
| `half-closed eyes` `closed eyes` `rolling eyes` `white pupils` ※ `hollow eyes` ※   | Unfocused gaze                                      |
| `ahegao`                                                                           | Ahegao (originally = rolled eyes + open mouth + tongue out; can override the three above) |
| `heart-shaped pupils` ※ `heart in eye` ※ `symbol-shaped pupils`                    | Heart-shaped pupils — hearts in the eyes            |
| `heavy breathing` `moaning`                                                        | Heavy breathing / moaning                           |
| `clenched teeth` `biting own lip` ※ `wince` `trembling` ※                          | Holding back                                        |
| `looking at viewer` `looking down` `looking back` `looking at penis` `eye contact` | Gaze                                                |

#### Bodily Fluids

| tag                                                       | English / Note                                |
| --------------------------------------------------------- | --------------------------------------------- |
| `sweat` `shiny skin` ※ `sweaty clothes` ※ `sweat stain` ※ | Sweat; `shiny skin` is that oily sheen — always pair it |
| `saliva` `wet` `drooling`                                 | Saliva                                        |
| `pussy juice`                                             | Vaginal juices                                |
| `cum`                                                     | Semen (parent tag)                            |
| `cum in pussy` `cum overflow` ※ `creampie`                | Internal ejaculation / overflow               |
| `cum in mouth` `cum on tongue` ※ `facial` ※               | In mouth / on tongue / facial                 |
| `cum on body` `cum on breasts` `cum string`               | On the body                                   |
| `internal cumshot` ※ + `x-ray` / `cross-section`          | X-ray cross-section                           |
| `ejaculation` `ejaculating while penetrated` ※            | Moment of ejaculation                         |
| `female ejaculation` ※                                    | Female ejaculation / squirting                |
| `after sex` ※ `morning after` ※                           | Aftermath state                               |

#### Camera and Poses

| tag                                                                                     | English / Note                              |
| --------------------------------------------------------------------------------------- | ------------------------------------------- |
| `pov` `pov hands` `pov crotch` `character pov` ※                                        | First person; with `pov` the male only shows hands and lower body |
| `from below` `from behind` `dutch angle` `backlighting`                                 | Low angle / from behind / dutch angle / backlighting |
| `cowboy shot` `upper body` `full body` `feet out of frame`                              | Framing                                     |
| `motion lines` `blurry foreground` `see-through silhouette`                             | Motion / blurred foreground / backlit silhouette |
| `spread legs` `leg up` `bent over` `all fours` `on back` `lying` `kneeling` `squatting` | Poses                                       |
| `arm grab` `arm held back` `arms behind back` `pinned` ※                                | Restraint                                   |
| `bound wrists` ※                                                                        | Bound — **don't tag unless the story calls for it** |

#### Setting / Background

`white background` `simple background` `gradient background` `indoors` `on bed` `bed sheet`
`pillow` `pillow hug` `window` `curtains` `classroom` `school desk` `tile wall` `night` `day`

---

## 10. Prompt Templates

### Full-page summary

Wrap `scene` in two tags (for the full format see `TECHNIQUES.md`, "Structure of a Page Prompt"):

```text
<|background_setting|>{location, time, lighting, one sentence}<|/background_setting|>
<|layout|>
LAYOUT AND STORY: PANEL ONE is … PANEL TWO is …
<|/layout|>
```

- The Characters list is automatically appended by the compiler as a `<|character_list|>` block — **don't write it by hand**
- Leave `summaryCaption` empty; filling it in invalidates everything above

### panel (scene panel)

Position + tags + background, **no character description** (characters go in the character box):

```text
PANEL ONE, top band across the full width, wide shot, a run-down one-room
apartment at night, one bare bulb, PLAIN WHITE BACKGROUND with no background
detail at all
```

### panel (sex panel)

Follow the skeleton in §9.2; each panel is one string of tags:

```text
PANEL TWO, the large panel across the BOTTOM,
{number + relationship: 1boy, 1girl, hetero, solo focus},
{action parent-child pair: sex, vaginal},
{nudity: completely nude},
{body: large breasts, navel, stomach, collarbone},
{expression: blush, half-closed eyes, tongue out},
{bodily fluids: sweat, shiny skin, saliva, cum in pussy},
{camera: pov, from below},
PLAIN WHITE BACKGROUND with no background detail at all
```

### character

```
CHARACTER ONE - RIN, inside PANEL TWO, {position}, {pose/orientation}, {special state for this panel}
```
