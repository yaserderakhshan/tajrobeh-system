<?php
declare(strict_types=1);

const PROVIDER = 'a3387e35-ac8c-4869-a5b1-a4897d01a920'; // pii:ok synthetic UUID
const OTHER_PROVIDER = 'f13ef368-c613-49fa-9f8b-bc82ebf10f1a'; // pii:ok synthetic UUID
const TJ_BRIDGE_PROFILE_CITY_PAGES = array(PROVIDER => 42, OTHER_PROVIDER => 43);
const TJ_BRIDGE_PROFILE_FIELD_PAGES = array(PROVIDER => 42, OTHER_PROVIDER => 44);

function add_action(...$arguments) {}
function add_filter(...$arguments) {}
function add_shortcode(...$arguments) {}
function get_post_type($id) { return $id === 42 ? 'tj_person' : 'page'; }
function get_post_status($id) { return $GLOBALS['status']; }
function get_permalink($id) { return 'https://test.example.invalid/team/sample/'; }
function get_the_title($id) { return 'Sample card page'; }
function wp_parse_url($value) { return parse_url($value); }
function wp_strip_all_tags($value) { return strip_tags($value); }
function wp_json_encode($value) { return json_encode($value); }
function get_option($key, $default = null) { return $default; }
function get_post_meta($id, $key, $single) { return $GLOBALS['meta']; }
function get_post_field($name, $id, $raw) { return $GLOBALS['cards'][$id]; }
function rest_ensure_response($data) { return new WP_REST_Response($data); }

class WP_Error {
    public function __construct(public string $code, public string $message, public array $data) {}
}

class WP_REST_Response {
    public array $headers = [];
    public function __construct(public array $data) {}
    public function header($key, $value) { $this->headers[$key] = $value; }
}

class WP_REST_Request {
    public function __construct(private array $body) {}
    public function get_body(): string { return json_encode($this->body, JSON_THROW_ON_ERROR); }
}

class PreviewDatabase {
    public string $options = 'wp_options';
    public string $posts = 'wp_posts';
    public array $managed = [];
    public function get_col($sql) { return array_keys($GLOBALS['cards']); }
    public function prepare($sql, $key) { return $key; }
    public function get_var($key) { return $this->managed[$key] ?? null; }
}

function ensure($condition, $case) {
    if (!$condition) throw new RuntimeException($case);
}

foreach (array('504064', '504078') as $snippet) {
    eval(preg_replace('/^<\?php/', '', file_get_contents(__DIR__ . '/../../snippets/' . $snippet . '.php')));
}

$wpdb = new PreviewDatabase();
$status = 'publish';
$meta = array('display' => 'Sample Provider', 'sp' => 'Approach One', 'degree' => 'Degree',
    'city' => 'Sample City', 'links' => 'private sample', 'phone' => 'private sample', 'focus' => 'private@example.invalid');
$cards = array(51 => '<a class="p3" href="/team/sample/"><b>Other display text</b><small>Approach Two</small></a>',
    52 => '<div class="thc"><b>Sample Provider</b><span class="sp">Old card</span></div>',
    53 => '<a class="p3" href="https://elsewhere.example.invalid/team/sample/"><b>Sample Provider</b></a>');
$input = array('op' => 'confirmed_profile_preview', 'providerUserId' => PROVIDER, 'pageId' => 42);
$route = fn($data) => tjd_route(new WP_REST_Request($data));
ensure($route($input)->code === 'bridge_profile_preview_disabled', 'flag off');
define('TJ_BRIDGE_PROFILE_PREVIEW_ENABLED', true);
ensure($route(array_replace($input, array('providerUserId' => OTHER_PROVIDER)))->code === 'bridge_profile_binding_conflict', 'wrong owner');
ensure($route(array_replace($input, array('pageId' => 43)))->code === 'bridge_profile_binding_conflict', 'wrong page');
$preview = $route($input);
ensure($preview->headers['Cache-Control'] === 'private, no-store', 'private response');
ensure($preview->data['path'] === '/team/sample/', 'canonical target');
ensure($preview->data['values']->degree === 'Degree' && !isset($preview->data['values']->focus)
    && !isset($preview->data['values']->links) && !isset($preview->data['values']->phone), 'only public values');
ensure(count($preview->data['cardPages']) === 1 && $preview->data['cardPages'][0]['pageId'] === 51
    && $preview->data['cardPages'][0]['state'] === 'matched', 'exact URL and foreign URL or title-only rejected');
$cards[51] .= $cards[51];
$duplicates = $route($input);
ensure($duplicates->data['cardPages'][0]['state'] === 'conflict'
    && $duplicates->data['cardPages'][0]['revision'] !== $preview->data['cardPages'][0]['revision'], 'duplicate cards and revision');
$snapshot = array('providerUserId' => PROVIDER, 'pageId' => 42, 'revision' => 'new-revision',
    'value' => 'Sample City', 'receipts' => array());
$wpdb->managed['tjp_bridge_city_42'] = json_encode($snapshot, JSON_THROW_ON_ERROR);
ensure($route($input)->data['revision'] !== $preview->data['revision'], 'same value with new managed revision');
$wpdb->managed['tjp_bridge_city_42'] = json_encode(array_replace($snapshot, array('providerUserId' => OTHER_PROVIDER)), JSON_THROW_ON_ERROR);
ensure($route($input)->code === 'bridge_profile_binding_conflict', 'stale owner in versioned metadata');
$wpdb->managed = [];
$status = 'private';
ensure($route($input)->code === 'bridge_profile_binding_invalid', 'private page denied');
echo "B16 profile preview fixtures passed\n";
