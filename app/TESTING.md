# Phone checklist

Do this on one iPhone (iOS 18.4 or later) and one Android phone (current Chrome). Write down the phone, its version, and the number of any step that fails.

**Prepare on the computer**

- `npm run test-cards`, then open `dist/test-cards.html`. It shows one QR code at a time.
- Get `dist/audio-pack.zip` onto the phone: Google Drive, AirDrop or a USB cable. Do not unzip it.
- Turn the phone's volume up.

**Install** (needs internet)

1. Open <https://manuelmfelix.github.io/music-timeline/> in Safari (iPhone) or Chrome (Android).
   - iPhone: the tab shows how to add the app to the Home Screen and has no import button. Add it and open the new icon. If iOS offers "Open as Web App", leave it on.
   - Android: use the Chrome menu, "Add to Home screen" or "Install app". Open the new icon.
2. Wait for "The app is saved and works offline."
3. Import `audio-pack.zip`. It ends with "242 songs ready".

**Play** (turn on airplane mode, and Wi-Fi off)

4. Close the app fully, open it again. It still says "242 songs ready".
5. Tap Start and allow the camera. The camera picture appears.
6. Scan card 001. The song starts **without another tap** and you can hear it.
7. Scan all 20 cards in a row. The camera question does not come back. Note any card that is slow to scan.
8. While a song plays: Stop, Replay, and let one play to the end. "Scan next card" appears after Stop and at the end.
9. After "Scan next card", keep pointing at the same card. It does not start again by itself.
10. Scan the last two test codes. The unknown card asks to update the app. The other one does nothing.
11. Type a number by hand. The song plays.
    - "How to play" opens from the start screen and from the Scan screen. Back returns there, and after Scan the camera works again.
12. A quick tap on "Hold to reveal" does nothing. Holding it for 1.5 seconds shows the year, artist and title, with a coloured record.
    - "Scan next card" on that screen opens the camera.
    - "Home" on the Scan and Playing screens stops the song and returns to the start screen. After Start, the camera works again.

**Interruptions**

13. During a song, switch to another app and come back. Then scan another card: camera and sound both work.
14. Close the app fully, open it again, tap Start and scan. **The sound is audible.** A known iOS 26 bug can make it silent; if so, note whether tapping Replay brings it back.
15. iPhone: turn on silent mode. The song is still audible.
16. Leave the phone on the table for 3 minutes on the Scan screen. The screen stays on.
17. Pull down the notification shade or Control Center during a song. It shows no artist, title or year.

## Results

| Date | Phone | Version | Failed steps and notes |
|---|---|---|---|
| 2026-12-16 | iPhone | not noted | None. All 17 steps passed (reported by the user) with the 20-song pack. |
| 2026-12-16 | Android | not noted | None. All 17 steps passed (reported by the user) with the 20-song pack. |
