import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const php = readFileSync(new URL('../wordpress/radar-price-widget/radar-price-widget.php', import.meta.url), 'utf8');

// 1. Privacy: disclosure says no site/visitor data is sent, so the iframe
// must not leak the embedding page URL (path + query) as Referer.
assert.match(php, /<iframe[^>]*referrerpolicy="no-referrer"/, 'iframe must carry referrerpolicy="no-referrer"');

// 2. PHP 8 fatals: non-scalar input (array/object from a filter or a
// hand-edited widget instance) must not reach sanitize_text_field/absint.
assert.match(php, /function rpw_sanitize_symbol\( \$symbol \) \{\s*\n\s*if \( ! is_scalar\( \$symbol \) \) \{ return 'GOLD'; \}/,
  'rpw_sanitize_symbol must guard non-scalar input');
assert.match(php, /function rpw_dimension\( \$value, \$min, \$max, \$fallback \) \{/,
  'width/height must go through a scalar-guarded helper');
assert.match(php, /\$width\s+= rpw_dimension\( \$width, 200, 1200, 300 \);/);
assert.match(php, /\$height = rpw_dimension\( \$height, 80, 800, 118 \);/);

// 3. Widget title filter may return a non-string; esc_html(array) is a
// PHP 8 TypeError. Cast only scalars, else empty title.
assert.match(php, /\$title = is_scalar\( \$title \) \? \(string\) \$title : '';/,
  'widget title must be scalar-guarded before esc_html');

// 4. update() with a non-array $new must not fatal on array access.
assert.match(php, /if \( ! is_array\( \$new \) \) \{ \$new = array\(\); \}/,
  'update() must guard non-array input');

// 5. A stored symbol outside the UI list (import/filter) must appear as a
// selected option in the form, not silently revert to GOLD on save.
assert.match(php, /if \( ! isset\( \$names\[ \$symbol \] \) \) \{ \$names\[ \$symbol \] = \$symbol; \}/,
  'form must keep an unlisted stored symbol selectable');

// 6. Unchanged contracts: credit opt-in default OFF, escaping intact,
// symbol whitelist shape unchanged.
assert.match(php, /get_option\( 'rpw_show_credit', 0 \)/, 'credit stays opt-in default OFF');
assert.match(php, /esc_url\( RPW_EMBED_BASE \. \$symbol \. '\?theme=' \. \$theme/, 'embed URL stays escaped');
assert.match(php, /preg_match\( '\/\^\[A-Z0-9\]\{2,12\}\$\/'/, 'symbol shape unchanged');

console.log('combined167-wordpress: 11/11 OK');
