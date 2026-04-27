# LosslessCut — Personal Fork by NamesZKP

> A fork of the excellent [LosslessCut](https://github.com/mifi/lossless-cut) by [@mifi](https://github.com/mifi), extended with the goal of transforming it into a fully-featured, all-in-one media player and video trimming suite.

---

This fork is a personal project built on top of LosslessCut — one of the best lossless video editing tools available. While the original software excels at precise, lossless video cutting and merging, my goal is to expand its capabilities so it can serve as a complete media management and playback experience — without ever leaving the app.

All credit for the original application, its architecture, and its core functionality belongs to **Mikael Finstad ([@mifi](https://github.com/mifi))**. This fork would not exist without his outstanding work. Please consider [supporting him directly](https://github.com/mifi/lossless-cut#support-the-project-).

---

**Why this fork?**

This fork focuses on turning LosslessCut into a **media player + editor hybrid**. If you watch and trim lots of clips across folders, want seamless playback between files, and prefer a cleaner fullscreen-first experience — this version removes the friction that exists in the original workflow.

---

**Goals**

- **All-in-one media experience** — Use LosslessCut not just as a trimming tool, but as a primary media player capable of managing and playing through entire folders of video files.
- **Smarter folder & playlist awareness** — The app should understand the context of the files around the one you're editing.
- **A cleaner, more immersive fullscreen experience** — Controls and panels that stay out of your way when you don't need them.
- **Quality-of-life improvements** — Small but meaningful additions that make daily use faster and more intuitive.

---

**Changes in This Fork**

*Folder-Aware Playlist*
The application now automatically detects other video files in the same folder as the currently open file and adds them to a playlist. A dedicated playlist panel sits alongside the existing Batch list, giving you a clean view to browse and switch between files. Files in the playlist also support drag and drop, letting you reorder or manage your queue with ease.

*Auto-Play Next File*
When a file finishes, the application automatically advances to the next file in the folder playlist — just like a media player.

*Persistent Playback Speed*
Your playback speed setting is preserved when switching between files in the batch or playlist. No more resetting to 1× every time you move to the next clip.

*Immersive Fullscreen Mode*
The timeline now auto-hides when the mouse is idle or moved away, keeping the viewing area clean during playback — reappearing instantly on hover. The side panels (batch list, segments) follow the same show-on-hover / hide-on-idle behavior, giving you a distraction-free fullscreen experience that feels far closer to a dedicated media player than a traditional editor.

*Timeline Segment Context Menu*
Right-clicking a segment directly on the timeline opens a context menu for quick actions — a small but frequently appreciated quality-of-life improvement.

---

**Roadmap**

This fork is actively in development. Planned areas of focus include further UI/UX refinements to the playlist and fullscreen experience, additional media player conveniences such as keyboard shortcuts and chapter navigation, and continued quality-of-life improvements to the segment and timeline workflows.

---

**Credits & Original Project**

All core functionality is built on **LosslessCut**, created and maintained by **Mikael Finstad**.

🔗 Original repo: [github.com/mifi/lossless-cut](https://github.com/mifi/lossless-cut)
❤️ Support Mifi: [Donation & Sponsorship links](https://github.com/mifi/lossless-cut#support-the-project-)

LosslessCut is a phenomenal piece of software and this fork exists because of how solid the foundation is. If you're looking for a stable, well-supported release, please use the original.

---

This project inherits the license of the original LosslessCut repository. See [LICENSE](./LICENSE) for details.
