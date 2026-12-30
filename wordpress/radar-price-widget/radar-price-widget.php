<?php
/**
 * Plugin Name:       Radar Price — Live Price Widget
 * Plugin URI:        https://radarprice.org/en/widget/
 * Description:       Embed a free live price box (gold, silver, crypto, currencies and more) with a shortcode or widget. Arabic RTL friendly. No API key, no account.
 * Version:           0.3.0
 * Author:            Radar Price
 * Author URI:        https://radarprice.org
 * License:           GPLv2 or later
 * License URI:       https://www.gnu.org/licenses/gpl-2.0.html
 * Text Domain:       radar-price-widget
 * Requires at least: 5.8
 * Requires PHP:      7.4
 *
 * External service disclosure: the widget renders an iframe served by
 * radarprice.org (https://radarprice.org/embed/{SYMBOL}). This plugin
 * itself sends nothing and sets no cookies; the visitor's browser loads
 * the iframe directly from radarprice.org, which therefore sees the
 * visitor's IP address and browser user-agent (the iframe carries
 * referrerpolicy="no-referrer", so the page URL is not sent). See
 * readme.txt for the full disclosure and privacy links.
 * Credit link: OFF by default. Site owner may opt in site-wide under
 * Settings → Radar Price Widget, or per embed with credit="1" in the
 * shortcode / the widget checkbox (WordPress.org Guideline 10). The
 * small "Powered by Radar Price" line inside the card itself is part
 * of the free embed and is disclosed in readme.txt.
 * Licence scope: GPLv2-or-later covers this plugin's CODE only. The
 * prices/data shown remain under the Radar Price site terms; no
 * open-data or redistribution licence is granted by this plugin.
 */

if ( ! defined( 'ABSPATH' ) ) { exit; }

define( 'RPW_VERSION', '0.3.0' );
define( 'RPW_EMBED_BASE', 'https://radarprice.org/embed/' );

/** Symbols offered in the UI. Any symbol the embed service knows also works
 *  via the shortcode; unknown symbols return a 404 card from the service. */
function rpw_symbols() {
	return array(
		'GOLD' => 'Gold', 'SILVER' => 'Silver', 'PLATINUM' => 'Platinum',
		'PALLADIUM' => 'Palladium', 'COPPER' => 'Copper', 'WTI' => 'WTI Crude Oil',
		'BRENT' => 'Brent Crude Oil', 'NATGAS' => 'Natural Gas', 'WHEAT' => 'Wheat',
		'CORN' => 'Corn', 'COFFEE' => 'Coffee', 'BTC' => 'Bitcoin', 'ETH' => 'Ethereum',
		'SP500' => 'S&P 500', 'EURUSD' => 'EUR/USD',
	);
}

function rpw_sanitize_symbol( $symbol ) {
	if ( ! is_scalar( $symbol ) ) { return 'GOLD'; }
	$symbol = strtoupper( sanitize_text_field( (string) $symbol ) );
	return preg_match( '/^[A-Z0-9]{2,12}$/', $symbol ) ? $symbol : 'GOLD';
}

/** Clamp a dimension; non-scalar input (PHP 8 TypeError in absint) falls back. */
function rpw_dimension( $value, $min, $max, $fallback ) {
	if ( ! is_scalar( $value ) ) { return $fallback; }
	return max( $min, min( $max, absint( $value ) ) );
}

/** Render the embed. $credit: null = use site setting (default OFF). */
function rpw_render( $symbol = 'GOLD', $width = 300, $height = 118, $credit = null, $theme = 'dark', $size = 'standard' ) {
	$symbol = rpw_sanitize_symbol( $symbol );
	$width  = rpw_dimension( $width, 200, 1200, 300 );
	$height = rpw_dimension( $height, 80, 800, 118 );
	if ( null === $credit ) {
		$credit = (bool) get_option( 'rpw_show_credit', 0 ); // opt-in, default OFF
	}
	$names = rpw_symbols();
	$label = isset( $names[ $symbol ] ) ? $names[ $symbol ] : $symbol;
	$theme = ( 'light' === $theme ) ? 'light' : 'dark';
	$size  = ( 'compact' === $size ) ? 'compact' : 'standard';
	if ( 'compact' === $size && 300 === (int) $width ) { $width = 240; $height = 84; }
	$html  = '<div class="rpw-widget">';
	$html .= sprintf(
		'<iframe src="%s" width="%d" height="%d" style="border:0;border-radius:12px;max-width:100%%" loading="lazy" referrerpolicy="no-referrer" title="%s"></iframe>',
		esc_url( RPW_EMBED_BASE . $symbol . '?theme=' . $theme . '&size=' . $size ), $width, $height,
		/* translators: %s: asset name, e.g. Gold */
		esc_attr( sprintf( __( '%s live price', 'radar-price-widget' ), $label ) )
	);
	if ( $credit ) {
		$html .= sprintf(
			'<div class="rpw-credit" style="font-size:12px;margin-top:4px"><a href="%s" rel="nofollow">%s</a></div>',
			esc_url( 'https://radarprice.org' ),
			esc_html__( 'Prices by Radar Price', 'radar-price-widget' )
		);
	}
	return $html . '</div>';
}

/** Parse an explicit credit attribute: "1"/"yes"/"true" on, "0"/"no"/"false"
 *  off, anything else (including absent) = null = use the site setting. */
function rpw_parse_credit( $value ) {
	if ( ! is_scalar( $value ) ) { return null; }
	$value = strtolower( trim( (string) $value ) );
	if ( in_array( $value, array( '1', 'yes', 'true' ), true ) ) { return true; }
	if ( in_array( $value, array( '0', 'no', 'false' ), true ) ) { return false; }
	return null;
}

/** [radar_price symbol="GOLD" width="300" height="118" credit="1"]
 *  credit is optional and explicit: omit it to follow the site setting
 *  (default off), credit="1" shows the credit link for this embed only,
 *  credit="0" hides it even if the site setting is on. */
function rpw_shortcode( $atts ) {
	$atts = shortcode_atts(
		array( 'symbol' => 'GOLD', 'width' => 300, 'height' => 118, 'credit' => '', 'theme' => 'dark', 'size' => 'standard' ), $atts, 'radar_price' );
	return rpw_render( $atts['symbol'], $atts['width'], $atts['height'], rpw_parse_credit( $atts['credit'] ), $atts['theme'], $atts['size'] );
}
add_shortcode( 'radar_price', 'rpw_shortcode' );

class RPW_Widget extends WP_Widget {
	public function __construct() {
		parent::__construct( 'rpw_widget',
			__( 'Radar Price — Live Price', 'radar-price-widget' ),
			array( 'description' => __( 'Free live gold/metal/crypto/currency price box.', 'radar-price-widget' ) ) );
	}
	public function widget( $args, $instance ) {
		$title  = apply_filters( 'widget_title', $instance['title'] ?? '' );
		$title = is_scalar( $title ) ? (string) $title : '';
		$symbol = $instance['symbol'] ?? 'GOLD';
		echo $args['before_widget']; // phpcs:ignore WordPress.Security.EscapeOutput
		if ( $title ) { echo $args['before_title'] . esc_html( $title ) . $args['after_title']; } // phpcs:ignore
		$credit = array_key_exists( 'credit', $instance ) ? (bool) $instance['credit'] : null;
		echo rpw_render( $symbol, 300, 118, $credit ); // phpcs:ignore WordPress.Security.EscapeOutput -- escaped in rpw_render
		echo $args['after_widget']; // phpcs:ignore
	}
	public function form( $instance ) {
		$title  = $instance['title'] ?? '';
		$title = is_scalar( $title ) ? (string) $title : '';
		$symbol = rpw_sanitize_symbol( $instance['symbol'] ?? 'GOLD' );
		$names = rpw_symbols();
		if ( ! isset( $names[ $symbol ] ) ) { $names[ $symbol ] = $symbol; }
		?>
		<p><label for="<?php echo esc_attr( $this->get_field_id( 'title' ) ); ?>"><?php esc_html_e( 'Title:', 'radar-price-widget' ); ?></label>
		<input class="widefat" id="<?php echo esc_attr( $this->get_field_id( 'title' ) ); ?>"
			name="<?php echo esc_attr( $this->get_field_name( 'title' ) ); ?>" type="text"
			value="<?php echo esc_attr( $title ); ?>"></p>
		<p><label for="<?php echo esc_attr( $this->get_field_id( 'symbol' ) ); ?>"><?php esc_html_e( 'Asset:', 'radar-price-widget' ); ?></label>
		<select class="widefat" id="<?php echo esc_attr( $this->get_field_id( 'symbol' ) ); ?>"
			name="<?php echo esc_attr( $this->get_field_name( 'symbol' ) ); ?>">
			<?php foreach ( $names as $sym => $name ) : ?>
				<option value="<?php echo esc_attr( $sym ); ?>" <?php selected( $symbol, $sym ); ?>><?php echo esc_html( $name ); ?></option>
			<?php endforeach; ?>
		</select></p>
		<p><label for="<?php echo esc_attr( $this->get_field_id( 'credit' ) ); ?>">
			<input id="<?php echo esc_attr( $this->get_field_id( 'credit' ) ); ?>"
				name="<?php echo esc_attr( $this->get_field_name( 'credit' ) ); ?>" type="checkbox" value="1"
				<?php checked( ! empty( $instance['credit'] ) ); ?>>
			<?php esc_html_e( 'Show a small "Prices by Radar Price" credit link under this widget (optional, off by default)', 'radar-price-widget' ); ?></label></p>
		<?php
	}
	public function update( $new, $old ) {
		if ( ! is_array( $new ) ) { $new = array(); }
		$title = $new['title'] ?? '';
		return array(
			'title'  => sanitize_text_field( is_scalar( $title ) ? (string) $title : '' ),
			'symbol' => rpw_sanitize_symbol( $new['symbol'] ?? 'GOLD' ),
			'credit' => ! empty( $new['credit'] ) ? 1 : 0,
		);
	}
}
add_action( 'widgets_init', function () { register_widget( 'RPW_Widget' ); } );

/** Settings page: credit link opt-in (default OFF). */
add_action( 'admin_menu', function () {
	add_options_page( 'Radar Price Widget', 'Radar Price Widget', 'manage_options',
		'rpw-settings', 'rpw_settings_page' );
} );
add_action( 'admin_init', function () {
	register_setting( 'rpw', 'rpw_show_credit', array(
		'type' => 'boolean', 'default' => 0,
		'sanitize_callback' => function ( $v ) { return $v ? 1 : 0; },
	) );
} );
function rpw_settings_page() {
	if ( ! current_user_can( 'manage_options' ) ) { return; }
	?>
	<div class="wrap"><h1><?php esc_html_e( 'Radar Price Widget', 'radar-price-widget' ); ?></h1>
	<p><?php esc_html_e( 'Use the shortcode [radar_price symbol="GOLD"] or the "Radar Price — Live Price" widget. Add credit="1" to a shortcode to show the credit link for that embed only (credit="0" hides it). Symbols: GOLD, SILVER, BTC, EURUSD and more — full builder:', 'radar-price-widget' ); ?>
	<a href="https://radarprice.org/en/widget/">radarprice.org/en/widget</a></p>
	<form method="post" action="options.php">
		<?php settings_fields( 'rpw' ); ?>
		<label><input type="checkbox" name="rpw_show_credit" value="1"
			<?php checked( (bool) get_option( 'rpw_show_credit', 0 ) ); ?>>
			<?php esc_html_e( 'Show a small "Prices by Radar Price" credit link under the widget (optional, off by default)', 'radar-price-widget' ); ?></label>
		<?php submit_button(); ?>
	</form></div>
	<?php
}
