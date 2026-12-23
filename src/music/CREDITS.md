# Music credits

- Piano sample recording: **Salamander Grand Piano** (Yamaha C5), Alexander Holm.
- Use: rendered arrangements of “Goodbye” for the local album and film modes; three recorded velocity layers, repitched where necessary, trimmed, filtered, spatially mixed and mastered.
- License of piano sample recordings: Creative Commons Attribution 3.0 Unported — https://creativecommons.org/licenses/by/3.0/
- Original instrument: https://sfzinstruments.github.io/pianos/salamander/
- Sample distribution: https://github.com/tambien/Piano/tree/master/audio
- Composition: “再见” by G.E.M. (邓紫棋). Arrangement reference: https://www.bilibili.com/opus/475959355102000359. The sample license does not license the underlying song composition. The project's software license does not apply to the composition.

The app includes pre-rendered audio only. To rebuild the piano masters locally, use Node 24 and Chrome:
1. Run `pwsh -File scripts/download-piano-samples.ps1` with PowerShell 7 (`pwsh`) from the project root.
2. Run `node scripts/decode-piano-samples.mjs`.
3. Run `node scripts/goodbye-chorus.mjs` to generate the film WAV, and `node scripts/goodbye-album.mjs` to generate the full album WAV. Run `node scripts/encode-goodbye-album.mjs` to encode the album WAV as stereo AAC-LC at 160 kb/s, retaining its full duration.

Raw sample files stay in the ignored .qa directory; they are not bundled with the web app.
