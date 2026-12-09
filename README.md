# Exercise Stamp Card

A small web app for doing a daily exercise routine: tap to stamp each set, or press
**Start workout** and let it run the whole routine hands-free, with a looping YouTube
demo of each move, countdowns, rest timers and beeps.

## How it is put together

| File | What it does |
|---|---|
| `index.html` | The page layout |
| `styles.css` | The look |
| `app.js` | Everything the app does |
| `exercises.json` | **Your exercises.** The app edits this file for you from its Settings screen |
| `exercise-library.json` | Exercise names the app suggests while you type, grouped by body area, with other names people use. Add your own entries in the same format |

Where things are kept:

- **Exercises, YouTube links and timings** are in `exercises.json` in this repository, so every
  device sees the same list and nothing is lost if a browser is cleared.
- **Daily stamps, finished sessions and the streak** are kept in each browser (localStorage).
- **The GitHub token** is kept only in the browser where you enter it. It is never committed.

## Setting up GitHub Pages (once)

1. In this repository open **Settings, Pages**.
2. Under **Build and deployment** choose **Deploy from a branch**, branch **main**, folder **/ (root)**, then **Save**.
3. After a minute the site is live at `https://<your-username>.github.io/exercise-tracker/`.

## Editing exercises from the app

The app saves to `exercises.json` through GitHub's API using a fine-grained personal access token:

1. GitHub, **Settings, Developer settings, Personal access tokens, Fine-grained tokens, Generate new token**.
2. **Repository access: Only select repositories**, pick this repository.
3. **Repository permissions: Contents, Read and write**. Nothing else.
4. In the app open **Settings**, paste the token and press **Connect**. Do this once per device you edit from.

Viewing the card and doing workouts needs no token.

The Settings button and the GitHub section only appear on a device that has a token, so people you
share the link with see just the card and the workout. To connect a new device, open the app's
address with `#settings` on the end, for example `https://rdaswani.github.io/exercise-tracker/#settings`.

## exercises.json format

```json
{
  "restBetween": 30,
  "exercises": [
    {
      "id": "pushups",
      "name": "Wall push-ups",
      "mode": "reps",
      "amount": 10,
      "sets": 3,
      "rest": 20,
      "youtube": "https://youtu.be/VIDEO_ID",
      "start": "0:42",
      "end": "0:55"
    }
  ]
}
```

- `mode` is `reps` (the workout waits for you to tap **Done**) or `time` (`amount` is seconds and it counts down).
- `rest` is the pause between sets of the same exercise; `restBetween` is the pause between exercises.
- `start` and `end` pick the part of the video that loops as the demo. Leave them out to play from the beginning.
- `area` is the body area chosen in Settings (one of the ids in `exercise-library.json`), used later to find exercises by body area.
- `secsPerRep` (optional, reps only) runs the set on a timer and says each rep number out loud.
- `id` keeps each exercise's stamps attached to it when you rename or reorder. Keep it unchanged.

## Sharing with a friend

They fork this repository, turn on Pages in their fork and create their own token. Their copy
has its own `exercises.json`, so your lists stay separate.
