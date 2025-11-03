# Jeopardy Board

A self-contained, browser-based Jeopardy game board with full host controls. The host can configure six categories with four questions each, manage custom media, and present questions on a dedicated player display.

## Features

- Six configurable categories with four questions each, including editable values, prompts, and answers.
- Host control panel with a mirrored board, question management tools, and scoring result buttons.
- Live player board that displays the Jeopardy grid and full-screen question overlays.
- Upload custom logo, background music/theme audio, and separate videos for correct and incorrect responses.
- Host-only preview panel for testing audio/video assets.
- Bonus question toggle for any clue, highlighted on both host and player boards.
- BroadcastChannel-powered syncing between the host and player views (falls back to the default board if opened alone).
- Local storage persistence for all board settings and media references.

## Getting started

1. Open `index.html` in a browser to display the player board.
2. Open `host.html` in a separate window (or use the **Open host controls** button on the player board).
3. From the host controls:
   - Customize the game title, logo, media, categories, and questions.
   - Click any question tile to show it on the player board.
   - Use **Reveal answer**, **Correct**, or **Wrong** to control the presentation and trigger feedback media.
   - Reset the board at any time with **Reset question tiles**.
4. Connect each view to its own display to run the game with a host screen and a player-facing board.

All settings are stored in the browser's local storage, so the board will reload with your latest configuration.

## Development

The project is a static site—no build step is required. Modify the HTML, CSS, or JavaScript files directly and refresh the browser to see changes.
