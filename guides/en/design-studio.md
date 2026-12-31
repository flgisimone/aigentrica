# Design Studio: approve the screens before Claude Code builds them

This guide explains how an idea becomes an approved screen, and what happens if you use Google Stitch. It is for people who want to see an interface before having it written.

[Italiano](../it/design-studio.md) · [The Design Studio on aigentrica.it](https://aigentrica.it/en/design-studio)

## In short

Changing a designed screen costs little; changing it once the code is written costs much more. In the Design Studio you look at the screens, ask for changes and approve. Only then, with a separate go-ahead, does development start.

![The Design Studio: revision 2 of a screen, with the choices Approve, Ask for changes and Reject.](../images/design-studio-en.png)

*The screenshot shows a sample project, with made-up data.*

The studio is in the [panel](local-panel.md), under **Dev Room**: with the panel off it does not work.

## From the brief to development

1. **Ask for a feature.** For example: “Design the screens to download invoices, before the code”.
2. **The agents write the brief.** The business department says who it is for and why; the design department says how it should work and what it looks like.
3. **The screens arrive.** If the project has a plan, the list comes from there. The phone version comes first, then tablet and computer.
4. **You review them**, one at a time.
5. **You authorise development.** It is a separate question, which comes when every screen has an approved revision.

Approving a screen means “the design is right”. It does not approve the code, which is checked later.

## Reviewing a screen

When an agent asks for your approval, the request appears in **To approve**, with the screen next to it. You have three choices:

| Choice | What happens |
|---|---|
| **Approve** | this revision becomes the reference |
| **Ask for changes** | the agent prepares another one; in the note, write what to change |
| **Reject** | the revision stays in the archive, marked as rejected |

A useful note says what is wrong and for whom: “On a phone you cannot see the Download button without scrolling” helps more than “I don't like it”.

If you answer too late and the agent is no longer waiting, you find the request in **Expired requests**, with the sentence to paste into Claude Code to get it back.

## Looking and comparing

- **Device**: phone, tablet or computer, at real size.
- **Zoom**: from 25 to 200%. Drag to move around.
- **Interact**: clicks go to the screen, so you can try menus and buttons.
- **Compare**: two revisions, side by side or stacked, to see what has changed.
- **Brief**: the text the screens come from.

## Looking at your app

Once your app is running, [connect it](dev-room.md#connecting-your-app) from the Dev Room or from here. At the top you choose the device and what to look at:

| View | What it shows |
|---|---|
| **Prototype** | the screen designed here |
| **App** | your app, on `localhost` |
| **Compare** | the two side by side, to see whether the result is what was approved |

While you develop, **See the last view** in the Dev Room brings back the last screen you looked at here.

## Who designs the screens

| | Claude Code's model | Google Stitch, optional |
|---|---|---|
| What you need | nothing to set up | a Google account and a Stitch key |
| Who receives the data | only the model's provider, as always | Google too |
| How the screen arrives | the model writes it in HTML | Stitch generates it, then it is saved in the project |

[Stitch](https://stitch.google.com/) is a Google service that generates interfaces from a description. You connect it to Claude Code as a separate server: AIgentrica does not call it. How to add the key: [Configuration](reference/configuration.md).

### What Google receives

Before the first screen of each project the panel shows you a notice, and you can go on without Stitch. In short:

- Google receives the prompts, the brief and the screens;
- a sample may be read by human reviewers;
- use for training models is off unless you turn it on: leave it off;
- Stitch's feedback button sends the content: do not use it.

Use only made-up data in the screens, never real names, emails or numbers. This applies without Stitch too.

## What stays in the project

Everything is in the `design/` folder, next to the code, and can be kept in git:

```
design/invoices/
  brief.md                  what it is for and what it should be like
  design.json               states, approvals and dates
  screens/<screen>/1.html   one revision per file
```

A new revision never deletes the previous one. `design.json` records what was approved and when, not who you are.

## Limits

- An approved screen is a design, not an app: the data is fake and nothing is saved.
- The preview loads styles and fonts from Tailwind and Google Fonts. The browser contacts them without sending the content of the screen, but without a network the look may change.
- A Stitch generation can take minutes. If it times out, it carries on at Google: ask the agent to check the list of screens, not to do it again.
- The agents check readability and accessibility, but the final judgement is yours.

---

Back to [Dev Room](dev-room.md) · Start again from [How the agent orchestrator works](agent-orchestrator.md) · [README](../../README.md)
