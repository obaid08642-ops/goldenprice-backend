=== Radar Price — Live Price Widget ===
Contributors: radarprice
Tags: gold price, live prices, widget, finance, currency
Requires at least: 5.8
Tested up to: 6.7
Requires PHP: 7.4
Stable tag: 0.1.0
License: GPLv2 or later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

Free live price box for gold, silver, metals, energy, crypto and currencies. Shortcode or widget, Arabic RTL friendly, no API key or account.

== Description ==

Put a self-updating live price box on any page or sidebar:

* Shortcode: `[radar_price symbol="GOLD"]` (optional `width` / `height`)
* Or drag the **Radar Price — Live Price** widget into a sidebar and pick the asset.
* Assets include GOLD, SILVER, PLATINUM, COPPER, WTI, BRENT, NATGAS, WHEAT, CORN, COFFEE, BTC, ETH, SP500, EURUSD — and any other symbol the Radar Price embed service knows.
* Arabic/RTL friendly; the card itself is served by Radar Price, which publishes prices in local currencies for 215 countries in 97 languages.
* No API key, no account, no pop-ups, no redirects. Lazy-loaded iframe.

The credit link ("Prices by Radar Price") is **off by default**. You may switch it on under Settings → Radar Price Widget if you want to credit the data source.

== External service ==

This plugin displays an iframe served by Radar Price:
`https://radarprice.org/embed/{SYMBOL}` (e.g. `/embed/GOLD`).
The plugin itself sends no data about your site or visitors; the visitor's browser
loads the price card directly from radarprice.org, as with any embed.
Radar Price: https://radarprice.org — widget builder: https://radarprice.org/en/widget/
Terms/privacy: https://radarprice.org (see site footer).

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
Only if you opt in under Settings → Radar Price Widget. It is off by default.

== Changelog ==
= 0.1.0 =
* First release: shortcode + sidebar widget, opt-in credit (default off).
