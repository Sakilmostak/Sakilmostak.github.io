# sakilmostak.github.io

My portfolio: https://sakilmostak.github.io

This site was created by [Claude](https://claude.ai), Anthropic's AI model. Claude designed it, wrote the code and the words, and drew the scenes, with me giving direction. The work it shows is mine, and the links go to the real pull requests.

It's plain HTML, CSS and JavaScript with no build step. The railway and town scenes are custom WebGL shaders, so there are no models, textures or libraries to download.

## What's moving

- The yard at the top is a small model of payout routing (`assets/js/sim.js`). Take a provider offline and its payouts turn back and find another track.
- The audit trail further down lists the events of that same model.
- The Google Pay demo does real cryptography (`assets/js/token.js`). The browser locks a token with throwaway keys, then opens it with the same steps as the decryptor I wrote for [Hyperswitch](https://github.com/juspay/hyperswitch).
- The lock, card-testing guard and vault demos each model a change I shipped in Hyperswitch, and link to it.
- The town at the end turns its lights on as you arrive, and near your pointer.

Visitors who ask for less motion get still pictures, and the page works without WebGL.

## Run it

```sh
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Update it

- Words: `index.html`
- Pull requests: `assets/data/pulls.json`, oldest first. Each row is number, repository, title, area, year, whether it repeats an earlier change, and lines changed. The total also appears in the heading and description in `index.html`.
- Colours and type: the top of `assets/css/site.css`

## Fonts

[Special Gothic](https://github.com/AlistairMcCready/Special-Gothic) and [National Park](https://github.com/benhoepner/National-Park), both under the SIL Open Font License. The licences are in `assets/fonts`.
