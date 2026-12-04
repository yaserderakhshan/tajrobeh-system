<?php
declare(strict_types=1);

const ARRAY_A = 'array';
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
function get_the_title($id) { return $id === 42 ? $GLOBALS['title'] : 'Sample card page'; }
function wp_parse_url($value) { return parse_url($value); }
function wp_strip_all_tags($value) { return strip_tags($value); }
function wp_json_encode($value, $flags = 0) { return json_encode($value, $flags); }
function wp_cache_delete(...$args) {}
function clean_post_cache(...$args) {}
function esc_html($value) { return htmlspecialchars($value, ENT_QUOTES, 'UTF-8'); }
function esc_attr($value) { return esc_html($value); }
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
    public function get_data(): array { return $this->data; }
}

class WP_REST_Request {
    public function __construct(private array $body) {}
    public function get_body(): string { return json_encode($this->body, JSON_THROW_ON_ERROR); }
}

class PreviewDatabase {
    public string $options = 'wp_options';
    public string $posts = 'wp_posts';
    public string $postmeta = 'wp_postmeta';
    public string $last_error = '';
    public array $managed = [];
    public int $commits = 0;
    public bool $failMeta = false;
    private ?array $transaction = null;
    public function get_col($sql) { return array_keys($GLOBALS['cards']); }
    public function prepare($sql, ...$args) { return array($sql, $args); }
    public function get_var($statement) { return $this->managed[$statement[1][0]] ?? null; }
    public function get_row($statement, $type) {
        $id = $statement[1][0];
        return $id === 42 ? array('ID' => $id) : (isset($GLOBALS['cards'][$id]) ? array('post_content' => $GLOBALS['cards'][$id]) : null);
    }
    public function get_results($statement, $type) {
        if (str_starts_with($statement[0], 'SELECT TABLE_NAME')) {
            return array_map(fn($name) => array('table_name' => $name, 'engine' => 'InnoDB'), $statement[1]);
        }
        return array(array('meta_id' => 101, 'meta_value' => wp_json_encode($GLOBALS['meta'])));
    }
    public function query($statement) {
        if ($statement === 'START TRANSACTION') {
            $this->transaction = [$GLOBALS['cards'], $GLOBALS['meta'], $GLOBALS['title'], $this->managed];
        } elseif ($statement === 'ROLLBACK') {
            [$GLOBALS['cards'], $GLOBALS['meta'], $GLOBALS['title'], $this->managed] = $this->transaction;
            $this->transaction = null;
        } elseif ($statement === 'COMMIT') {
            $this->transaction = null;
            $this->commits++;
        } else {
            [$name, $value] = $statement[1];
            $this->managed[$name] = $value;
        }
        return 1;
    }
    public function update($table, $values, $where) {
        if ($table === $this->postmeta) {
            if ($this->failMeta) return false;
            $GLOBALS['meta'] = json_decode($values['meta_value'], true, JSON_THROW_ON_ERROR);
        } elseif (isset($values['post_title'])) {
            $GLOBALS['title'] = $values['post_title'];
        } else {
            $GLOBALS['cards'][$where['ID']] = $values['post_content'];
        }
        return 1;
    }
    public function insert($table, $values) {
        if (isset($this->managed[$values['option_name']])) return false;
        $this->managed[$values['option_name']] = $values['option_value'];
        return 1;
    }
}

function ensure($condition, $case) {
    if (!$condition) throw new RuntimeException($case);
}

foreach (array('504064', '504078') as $snippet) {
    eval(preg_replace('/^<\?php/', '', file_get_contents(__DIR__ . '/../../snippets/' . $snippet . '.php')));
}

$wpdb = new PreviewDatabase();
$status = 'publish';
$title = 'Sample Provider';
$meta = array('display' => 'Sample Provider', 'sp' => 'Approach One', 'degree' => 'Degree',
    'city' => 'Sample City', 'links' => 'private sample', 'phone' => 'private sample', 'focus' => 'private@example.invalid');
$cards = array(51 => '<a class="p3" href="/team/sample/"><b>Other display text</b><small>Approach Two</small></a>',
    52 => '<div class="thc"><b>Sample Provider</b><span class="sp">Old card</span></div>',
    53 => '<a class="p3" href="https://elsewhere.example.invalid/team/sample/"><b>Sample Provider</b></a>');
$input = array('op' => 'confirmed_profile_preview', 'providerUserId' => PROVIDER, 'pageId' => 42);
$route = fn($data) => tjd_route(new WP_REST_Request($data), true);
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

$status = 'publish';
$cards[51] = '<a class="p3" href="/team/sample/"><b>Other display text</b><small>Approach Two</small></a>';
const ACTION = '8d13d12d-5379-4df4-b32e-925caf8cb647'; // pii:ok synthetic UUID
const STALE = '81ccb60e-0e61-4d86-bbc3-ea51b1224a50'; // pii:ok synthetic UUID
$command = array('op' => 'confirmed_profile_publish', 'providerUserId' => PROVIDER, 'pageId' => 42,
    'operationId' => ACTION, 'sourceRevision' => str_repeat('b', 64), 'expectedRevision' => $preview->data['revision'],
    'cardPages' => array(array('pageId' => 51, 'revision' => hash('sha256', $cards[51]))),
    'values' => array('displayName' => 'Confirmed Name', 'approach' => 'CBT',
        'topics' => "Stress\nLife changes", 'languages' => 'fa', 'country' => 'IR',
        'sessionModes' => 'online', 'bio' => 'Confirmed biography'));
ensure($route($command)->code === 'bridge_profile_publish_disabled', 'publication flag off');
ensure(tjd_route(new WP_REST_Request($command))->code === 'tjd_profile_auth', 'admin route cannot invoke paired publication');
define('TJ_BRIDGE_PROFILE_PUBLISH_ENABLED', true);
$initial = $route($input)->data;
$command['expectedRevision'] = $initial['revision'];
$unmapped = array_replace($command, array('cardPages' => []));
ensure($route($unmapped)->code === 'bridge_profile_revision_conflict', 'missing linked card rejected');
$stale = array_replace($command, array('expectedRevision' => str_repeat('a', 64)));
ensure($route($stale)->code === 'bridge_profile_revision_conflict', 'stale page rejected');
$cards[51] .= $cards[51];
$ambiguous = $command;
$ambiguous['cardPages'][0]['revision'] = hash('sha256', $cards[51]);
ensure($route($ambiguous)->code === 'bridge_profile_binding_conflict', 'ambiguous card rejected despite fresh revision');
$cards[51] = substr($cards[51], 0, intdiv(strlen($cards[51]), 2));
$previousCards = $cards;
$previousMeta = $meta;
$wpdb->failMeta = true;
ensure($route($command)->code === 'bridge_profile_unavailable' && $cards === $previousCards && $meta === $previousMeta,
    'partial projection rolled back');
$wpdb->failMeta = false;
$receipt = $route($command)->data;
ensure($wpdb->commits === 1 && count($receipt['fieldKeys']) === 7 && $receipt['cardPages'] === [51], 'all seven published once');
ensure($title === 'Confirmed Name' && $meta['degree'] === 'Degree' && $meta['links'] === 'private sample', 'protected fields preserved');
ensure($cards[52] === $previousCards[52] && $cards[53] === $previousCards[53]
    && str_contains($cards[51], 'href="/team/sample/"'), 'unmapped cards untouched and link preserved');
ensure($route($command)->data === $receipt && $wpdb->commits === 1, 'same operation replays without another write');
$read = array('op' => 'confirmed_profile_receipt', 'providerUserId' => PROVIDER, 'pageId' => 42, 'operationId' => ACTION);
ensure($route($read)->data === $receipt, 'independent receipt read');
$updated = $route($input)->data;
ensure($updated['revision'] !== $command['expectedRevision'] && $updated['values']->bio === 'Confirmed biography'
    && $updated['values']->country === 'IR' && $updated['cardPages'][0]['cards'][0]['values']->name === 'Confirmed Name',
    'independent public page and exact card readback');
ensure($route(array_replace($command, array('operationId' => STALE)))->code === 'bridge_profile_revision_conflict',
    'old baseline cannot submit a second operation');
$changed = $command;
$changed['values']['bio'] = 'Changed biography';
ensure($route($changed)->code === 'bridge_profile_operation_conflict', 'changed replay payload conflicts');
echo "B16 publication fixtures passed\n";
