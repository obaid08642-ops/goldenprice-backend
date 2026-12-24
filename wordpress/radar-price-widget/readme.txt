=== Radar Price — Live Price Widget ===
Contributors: radarprice
Tags: gold price, live prices, widget, finance, currency
Requires at least: 5.8
Tested up to: 6.7
Requires PHP: 7.4
Stable tag: 0.2.0
License: GPLv2 or later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

Free live price box for gold, silver, metals, energy, crypto and currencies. Shortcode or widget, Arabic RTL friendly, no API key or account.

== Description ==

Put a self-updating live price box on any page or sidebar:

* Shortcode: `[radar_price symbol="GOLD"]` (optional `width` / `height` / `credit`)
* Or drag the **Radar Price — Live Price** widget into a sidebar and pick the asset.
* Assets include GOLD, SILVER, PLATINUM, COPPER, WTI, BRENT, NATGAS, WHEAT, CORN, COFFEE, BTC, ETH, SP500, EURUSD — and any other symbol the Radar Price embed service knows.
* Arabic/RTL friendly; the card itself is served by Radar Price, which publishes prices in local currencies for 215 countries in 97 languages.
* No API key, no account, no pop-ups, no redirects. Lazy-loaded iframe.

Attribution, explicitly: the card itself shows a small "Powered by Radar Price" line — that is part of the free embed. The separate credit link under the widget ("Prices by Radar Price") is **off by default** and entirely optional: switch it on site-wide under Settings → Radar Price Widget, per embed with `[radar_price symbol="GOLD" credit="1"]` (`credit="0"` hides it even if the site setting is on), or per widget with its checkbox. The widget works exactly the same with the credit link off.

Licence scope: GPLv2-or-later covers this plugin's code only. The prices and data displayed remain under the Radar Price site terms; this plugin grants no open-data, commercial-use or redistribution licence for the data. Prices are indicative and may be delayed; they are not a shop quote or financial advice.

== External service ==

This plugin displays an iframe served by Radar Price:
`https://radarprice.org/embed/{SYMBOL}` (e.g. `/embed/GOLD`).
The plugin itself sends no data and sets no cookies. The visitor's
browser loads the price card directly from radarprice.org, so
radarprice.org sees the visitor's IP address and browser user-agent,
as with any embed. The iframe carries `referrerpolicy="no-referrer"`,
so the URL of your page is not sent. No data about your site, your
WordPress installation or your logged-in users is transmitted by the
plugin.
Radar Price: https://radarprice.org — widget builder: https://radarprice.org/en/widget/
Terms: https://radarprice.org/en/terms/ — Privacy: https://radarprice.org/en/privacy/

== Installation ==

1. Upload the plugin folder to `/wp-content/plugins/`, or install from the WordPress.org directory.
2. Activate it.
3. Add `[radar_price symbol="GOLD"]` to a post/page, or add the widget under Appearance → Widgets.

== Frequently Asked Questions ==

= Does it need an API key? =
No. The embed is free with no account. Developers who want raw data can get a free API key at https://radarprice.org/en/developers/

= Can I show prices in my local currency / Arabic? =
The embed card follows Radar Price's localisation; build and preview variants at https://radarprice.org/ar/widget/ (Arabic) or https://radarprice.org/en/widget/ (English).

= Is there a credit link? =
Only if you opt in: site-wide under Settings → Radar Price Widget, per shortcode with `credit="1"`, or per widget with its checkbox. It is off by default, and `credit="0"` turns it off for one embed even when the site setting is on. The small "Powered by Radar Price" line inside the card itself is part of the free embed.

= What data leaves my site? =
None from the plugin. The visitor's browser loads the card iframe from radarprice.org (IP address and user-agent visible to that server; no referrer). See the External service section above.

== Changelog ==
= 0.2.0 =
* Per-embed credit control: shortcode `credit="1"/"0"` and a per-widget checkbox (still off by default everywhere).
* Readme/header: explicit external-service and privacy disclosure, and code-vs-data licence scope.

= 0.1.0 =
* First release: shortcode + sidebar widget, opt-in credit (default off).
