---
tags: [tour]
---

Every kind of Markdown Ragstone shows. Put the cursor on a line to see its marks; switch to reading view (the book icon) to see it as it reads.

## Headings

# Heading 1
## Heading 2
### Heading 3
#### Heading 4
##### Heading 5
###### Heading 6

The Jetty's `/` lists this note's headings, and its **Outline** plank shows them all.

## Text

**Bold**, *italics*, ***both***, ==a highlight==, ~~struck out~~ and `inline code`. A line break inside a paragraph is kept,
as it is here.

%%A comment like this one is hidden in reading view and in exports.%%

> A quotation starts with `>`.
>
> It can run over several paragraphs.

---

That line above is a divider (`---` on a line of its own).

## Callouts

> [!tip] Learn the equation first
> The rest of [[Photosynthesis]] follows from it.

> [!warning]
> With no title of its own, a callout is headed by its kind.

> [!question] Where does the oxygen come from?

> [!example] What a leaf needs
> - Light
> - Water
> - Carbon dioxide

A quotation that starts with a kind in brackets, `> [!tip] A title`, is a coloured box. The kinds are note, tip, question, warning, danger, example and quote; `/callout` starts one.

## Lists

- A bullet
    - A nested bullet
        - A third level
- Wrapped text in a long point lines up under the text rather than under the bullet, which this point is long enough to show

1. A numbered point
2. Another
    1. A nested number
3. Enter continues a list; Enter on an empty point ends it

- [ ] A task to do
- [x] A task done
- [/] A task in progress
- [-] A task cancelled

## Code

Inline `code` keeps its text. A block keeps its lines:

```
6CO2 + 6H2O -> C6H12O6 + 6O2
  a block keeps    its spacing
```

```js
// With a language named, it is coloured.
const rate = bubbles / minutes;
```

## Links and footnotes

A link to another note: [[Photosynthesis]]. A link to a heading: [[Photosynthesis#Two stages]]. With other words shown: [[Mitochondria|the powerhouse of the cell]].

A footnote.[^1] Another.[^2]

## Spelling

These two words are spelt wrong on purpose: recieve, seperate. Names, links and `code` are not checked. With **Legal terms** on (Settings › Editor › Spelling), legal words such as estoppel, obiter dicta and ibid are not marked either.

[^1]: Footnotes are numbered in reading view and exports.
[^2]: For legal writing, the AGLC4 plugin checks footnotes as citations: see [[Negligence essay]].
