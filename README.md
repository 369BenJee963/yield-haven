# Yield Haven

A lightweight weekly DeFi position tracker. Add a position, record a weekly token balance or USD value, and see performance calculated from your own snapshots. No account, backend, dependencies, API keys, or invented market data.

## Use on your phone

Once deployed, open [Yield Haven](https://369benjee963.github.io/yield-haven/) on your phone. On iPhone, use Safari's **Share → Add to Home Screen**. On Android, use Chrome's **Install app** or **Add to Home screen** menu.

The app and its code are public. Your positions are stored only in the browser on each device; they are not sent to GitHub and do not sync between your phone and computer. Use the same device/browser for your saved data, and keep a separate record of important information.

## Run locally

```sh
python3 -m http.server 4173
```

Open `http://localhost:4173`. To create the static production build:

```sh
npm run build
```

Run calculation and migration tests:

```sh
npm test
```

## Weekly workflow

1. Select **Add position** and enter a name, ticker, optional protocol, and whether to track token balance or USD position value.
2. Open the position and select **Add weekly snapshot**.
3. Enter the date, quantity or USD value, optional token price, deposits, withdrawals, and notes.

Snapshots save in this browser’s local storage and are kept when the app is closed and reopened in the same browser. The app can be installed as a PWA from a supported browser. Data does not sync or back up automatically.

## Calculations

- Token yield adjusts the quantity change for token deposits and withdrawals. Price appreciation is calculated separately; total return compounds yield and price change.
- USD-valued positions show flow-adjusted **total performance**, not yield.
- 7-day, 30-day, and YTD metrics use the closest snapshot on or before each target and show the actual dates used. Missing baseline data stays blank.
- Average weekly yield compounds observed snapshot intervals. APY is a geometric annualized estimate, not realized yield.
- Prices are entered manually. A price is optional for saving a token snapshot; without both start and end prices, total return is unavailable, but yield can still be calculated.
- Cash flow amounts use the position’s measurement unit: tokens for token positions, USD for value positions.

The app is a personal tracking tool, not financial advice or a source of verified market data.
