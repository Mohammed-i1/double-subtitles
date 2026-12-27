<div align="center">

<img src="extension/icons/icon128.png" width="96" alt="Double Subtitles icon">

# Double Subtitles

**Two subtitles. One screen. Learn while you watch.**

![Version](https://img.shields.io/badge/version-1.13-7c6cff?style=for-the-badge)
![Manifest V3](https://img.shields.io/badge/Manifest-V3-4285F4?style=for-the-badge&logo=googlechrome&logoColor=white)

![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)
![HTML5](https://img.shields.io/badge/HTML5-E34F26?style=for-the-badge&logo=html5&logoColor=white)
![CSS3](https://img.shields.io/badge/CSS3-1572B6?style=for-the-badge&logo=css&logoColor=white)
![Chrome Extension](https://img.shields.io/badge/Chrome_Extension-4285F4?style=for-the-badge&logo=googlechrome&logoColor=white)
![Zero dependencies](https://img.shields.io/badge/dependencies-zero-2ea44f?style=for-the-badge)

<br>

<img src="docs/player.png" width="900" alt="Illustration of a video page with an English subtitle and an Arabic subtitle shown together">

</div>

## The idea

One subtitle helps you follow the story. Two help you learn the language.

Put the language you are learning on one line and your own on the other. When a new word comes up, its meaning is already there. No pausing, no switching tabs.

It also helps when you watch with someone who reads a different language: one screen, and each of you gets your own line.

## Works with

![YouTube](https://img.shields.io/badge/YouTube-FF0000?style=for-the-badge&logo=youtube&logoColor=white)
![Online video players](https://img.shields.io/badge/Online_Video_Players-7c6cff?style=for-the-badge&logo=html5&logoColor=white)

## The menu

<div align="center">
<img src="docs/menu.png" width="640" alt="The extension menu: subtitle choices on the left, display settings on the right">
</div>

## Features

### Two lines, your choice
Pick any available subtitle for the top line and another for the bottom. Each line has its own on/off switch, so you can hide your translation, test yourself, and bring it back.

### Finds subtitles for you
The extension picks up the subtitles the video page provides and lists them in the menu, named by language with a short sample of the text.

### Bring your own file
Load `.srt` or `.vtt` files from your computer. Older Arabic files with a legacy encoding are read correctly too.

### Fix the timing
If a subtitle runs early or late, set a delay in seconds. Each line is adjusted separately.

### Make it readable
Choose the text color, shading color and shading strength of each line, then set the text size and the height from the bottom of the video.

### Cleaner text
Hide `[sound descriptions]` such as `[door slams]` and keep only the dialogue.

### Set it once
Your languages, delays and style are remembered for the next episode. **Forget** clears the saved languages and delays.

### No double vision
The player's own subtitles are hidden while yours are on screen. One switch brings them back.

### Right-to-left ready
Arabic and other right-to-left languages display in the correct direction.

## Install

1. Download this repository (**Code → Download ZIP**) and unzip it.
2. Open `chrome://extensions` in Chrome or another Chromium-based browser.
3. Turn on **Developer mode**.
4. Click **Load unpacked** and select the `extension` folder.

## Use

1. Open a video and press play.
2. Click the extension icon.
3. Choose a subtitle for the top line and one for the bottom line.

If a language is missing from the list, select it once in the player's own subtitle menu, or load a subtitle file. Subtitles drawn as images cannot be read.

## Under the hood

The code follows Model-View-Controller.

```
extension/
├── manifest.json
├── icons/
└── src/
    ├── model/        subtitle parsing, languages, the subtitle library, settings
    ├── view/         the on-video lines, the popup, and their stylesheets in styles/
    ├── controller/   connects the models and views, finds the video
    └── page/         runs inside the web page and notices subtitle downloads
tests/                model tests
```

Plain JavaScript: no frameworks, no libraries and no build step.

Run the tests with Node.js:

```
node --test
```

## Privacy

Your settings are stored in your browser. The extension has no server, account or tracking. It asks for access to all sites so it can find the video wherever you watch, and it only reads subtitles that the video page itself provides.

<sub>The video page above is an illustration with made-up titles and channels, not a real screenshot. The subtitles and menu are drawn by the extension code.</sub>
