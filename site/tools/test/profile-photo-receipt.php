<?php
function add_action(...$args) {}
function add_filter(...$args) {}
function add_shortcode(...$args) {}
function get_post_status($id) { return $GLOBALS['status']; }
function get_post_meta($id, $key, $single) { return $key === '_tjp_photo_receipt' ? $GLOBALS['receipt'] : json_encode($GLOBALS['stored']); }
function get_post_type($id) { return $id === 42 ? 'tj_person' : 'post'; }
function wp_get_attachment_url($id) { return 'https://qa.invalid/fixture-' . $id; }
function wp_make_link_relative($url) { return parse_url($url, PHP_URL_PATH); }
function wp_get_attachment_metadata($id) { return $GLOBALS['metadata'][$id] ?? false; }
eval(file_get_contents(__DIR__ . '/../../snippets/504078.php'));
$status = 'publish';
$action = str_repeat('a', 64);
$variants = [];
foreach (['hero' => [1,720,900], 'hero_s' => [2,360,450], 'avatar' => [3,160,160]] as $kind => [$id,$w,$h]) {
    $variants[$kind] = ['id' => $id, 'url' => '/fixture-' . $id];
    $metadata[$id] = ['width' => $w, 'height' => $h];
    $stored['img'][$kind] = $variants[$kind]['url'];
}
function check_photo($value) { if (!$value) throw new Exception('photo receipt mismatch'); }
$r = tjp_published_photo_receipt(42, $action, $variants);
check_photo($r['actionId'] === $action && $r['postId'] === 42 && $r['variants']['hero']['height'] === 900 && $r['variants']['avatar']['mediaId'] === 3);
$receipt = $r;
check_photo(tjp_read_photo_receipt(42, $action) === $r);
check_photo(tjp_read_photo_receipt(99, $action) === null);
check_photo(tjp_read_photo_receipt(42, str_repeat('b', 64)) === null);
check_photo(tjp_published_photo_receipt(42, null, $variants) === null);
$status = 'draft';
check_photo(tjp_published_photo_receipt(42, $action, $variants) === null);
$status = 'publish';
$stored['img']['hero_s'] = '/older';
check_photo(tjp_published_photo_receipt(42, $action, $variants) === null);
$stored['img']['hero_s'] = $variants['hero_s']['url'];
unset($metadata[3]);
check_photo(tjp_read_photo_receipt(42, $action) === null);
check_photo(tjp_published_photo_receipt(42, $action, $variants) === null);
echo "OK\n";
