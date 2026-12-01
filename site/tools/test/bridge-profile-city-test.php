<?php
// آزمون قرارداد با وردپرس و پایگاه دادهٔ ساختگی.
const ARRAY_A = 'array';
const ACCOUNT = '11000000-0000-4000-8000-000000000001'; // pii:ok synthetic UUID
const OTHER = '11000000-0000-4000-8000-000000000009'; // pii:ok synthetic UUID
const FIRST = '11000000-0000-4000-8000-000000000002'; // pii:ok synthetic UUID
const SECOND = '11000000-0000-4000-8000-000000000003'; // pii:ok synthetic UUID
const THIRD = '11000000-0000-4000-8000-000000000004'; // pii:ok synthetic UUID
const PAGE = 42;
const TEST_SECRET = 'synthetic-profile-publisher-test-key';

function add_action($name, $call, $priority = 10) { if ($name === 'rest_api_init') $call(); }
function add_filter(...$args) {}
function add_shortcode(...$args) {}
function register_rest_route($namespace, $path, $route) {
    $GLOBALS['routes'][$path] = $route;
}
function wp_json_encode($value, $flags = 0) { return json_encode($value, $flags); }
function get_post_type($page) { return $page === PAGE ? 'tj_person' : 'post'; }
function get_post_status($page) { return $GLOBALS['post_status'] ?? 'publish'; }
function rest_ensure_response($value) { return $value; }
function wp_cache_delete(...$args) {}
function clean_post_cache(...$args) {}
function get_option($name, $fallback = null) { return $GLOBALS['wpdb']->optionsData[$name] ?? $fallback; }
function get_post_meta($id, $key, $single) { return $GLOBALS['wpdb']->baseline; }

class WP_Error {
    function __construct(public $code, public $message, public $data) {}
}

class CityTestRequest {
    function __construct(private $method, private $body, private $timestamp, private $signature) {}
    function get_method() { return $this->method; }
    function get_body() { return $this->body; }
    function get_header($key) {
        return match (strtolower($key)) {
            'tajrobeh-profile-timestamp' => $this->timestamp,
            'tajrobeh-profile-signature' => $this->signature,
            default => '',
        };
    }
}

class CityTestDatabase {
    public $options = 'wp_options';
    public $postmeta = 'wp_postmeta';
    public $posts = 'wp_posts';
    public $last_error = '';
    public $optionsData = array();
    public $baseline = '{"city":"Town One","bio":"Existing public biography"}';
    public $attempts = 0;
    public $changeOnWrite = null;

    function prepare($sql, ...$args) { return array($sql, $args); }
    function get_var($statement) { return $this->optionsData[$statement[1][0]] ?? null; }
    function get_results($statement, $type) { return array(array('meta_id' => 1, 'meta_value' => $this->baseline)); }
    function query($statement) {
        $this->attempts++;
        if ($this->changeOnWrite !== null) {
            ($this->changeOnWrite)();
            $this->changeOnWrite = null;
        }
        list($sql, $args) = $statement;
        if (strpos($sql, 'INSERT IGNORE') === 0) {
            list($name, $value, $page, $meta, $expected) = $args;
            if (isset($this->optionsData[$name]) || $this->baseline !== $expected) return 0;
        } else {
            list($page, $value, $name, $expected) = $args;
            if (($this->optionsData[$name] ?? null) !== $expected) return 0;
        }
        if (get_post_status($page) !== 'publish') return 0;
        $this->optionsData[$name] = $value;
        return 1;
    }
}

$body = file_get_contents(__DIR__ . '/../../snippets/504078.php');
eval(preg_replace('/^<\?php/', '', $body));
$wpdb = new CityTestDatabase();
$route = $GLOBALS['routes']['/people/bridge-profile-city'];

function request($method, $input, $signature = null, $timestamp = null) {
    $timestamp = $timestamp ?? (string) time();
    if ($method === 'GET') $_SERVER['QUERY_STRING'] = $input;
    return new CityTestRequest($method, $method === 'POST' ? $input : '', $timestamp, $signature ??
        ('v1=' . hash_hmac('sha256', "profile-city.v1\n" . $method . "\n" . $timestamp . "\n" . $input, TEST_SECRET)));
}

function write_body($operation, $previous, $expected, $value, $user = ACCOUNT, $page = PAGE) {
    return json_encode(array('providerUserId' => $user, 'pageId' => $page, 'operationId' => $operation,
        'expectedRevision' => $previous, 'expectedValue' => $expected, 'value' => $value));
}
function receipt_query($operation) { return 'providerUserId=' . ACCOUNT . '&pageId=' . PAGE . '&operationId=' . $operation; }
function run_request($request) {
    $route = $GLOBALS['route'];
    $allowed = ($route['permission_callback'])($request);
    return $allowed === true ? ($route['callback'])($request) : $allowed;
}
function check($condition, $case) {
    if (!$condition) {
        echo 'Failed: ', $case, "\n";
        exit(1);
    }
}
function expect_error($result, $code, $status) {
    check($result instanceof WP_Error && $result->code === $code && $result->data['status'] === $status, $code);
}

$vector = request('GET', receipt_query(FIRST), null, '1800000000');
check($vector->get_header('Tajrobeh-Profile-Signature') ===
    'v1=caa6c0e0a48ddd67a4ccb017641d19ae0b9d2bbb414b142ba35946e11f799309', 'shared signed receipt lookup vector');

$first = write_body(FIRST, null, 'Town One', 'Town Two');
expect_error(run_request(request('POST', $first)), 'bridge_profile_disabled', 404);
define('TJ_BRIDGE_PROFILE_CITY_ENABLED', true);
define('TJ_BRIDGE_PROFILE_CITY_SECRET', TEST_SECRET);
define('TJ_BRIDGE_PROFILE_CITY_PAGES', array(ACCOUNT => PAGE));
expect_error(run_request(request('POST', $first, 'v1=' . str_repeat('0', 64))), 'bridge_profile_invalid_signature', 401);
expect_error(run_request(request('POST', $first, null, (string) (time() - 301))), 'bridge_profile_invalid_signature', 401);
expect_error(run_request(request('POST', write_body(FIRST, null, 'Town One', 'Town Two', OTHER))), 'bridge_profile_binding_invalid', 403);
expect_error(run_request(request('POST', write_body(FIRST, null, 'Town One', 'Town Two', ACCOUNT, 43))), 'bridge_profile_binding_invalid', 403);
expect_error(run_request(request('GET', receipt_query(FIRST))), 'bridge_profile_receipt_not_found', 404);
expect_error(run_request(request('POST', write_body(FIRST, null, 'Town One', str_repeat('a', 101)))), 'bridge_profile_invalid_request', 400);
expect_error(run_request(request('POST', write_body(FIRST, null, 'Town One', '<b>Town Two</b>'))), 'bridge_profile_invalid_request', 400);
check($wpdb->attempts === 0, 'unsigned and read-only requests leave the database alone');

$published = run_request(request('POST', $first));
check(is_array($published) && $published === array('providerUserId' => ACCOUNT, 'pageId' => PAGE,
    'operationId' => FIRST, 'previousRevision' => null, 'revision' => FIRST, 'value' => 'Town Two'), 'first committed receipt');
check(tjp_data(PAGE) === array('city' => 'Town Two', 'bio' => 'Existing public biography'), 'page reads committed city and its base biography');
check(run_request(request('POST', $first)) === $published && $wpdb->attempts === 1, 'same operation replays without a second write');
expect_error(run_request(request('POST', write_body(FIRST, null, 'Town One', 'Other town'))), 'bridge_profile_operation_conflict', 409);
expect_error(run_request(request('POST', write_body(THIRD, null, 'Town Two', 'Other town'))), 'bridge_profile_revision_conflict', 409);

$reverted = run_request(request('POST', write_body(SECOND, FIRST, 'Town Two', 'Town One')));
check(is_array($reverted) && $reverted['previousRevision'] === FIRST && $reverted['revision'] === SECOND, 'rollback gets its own revision');
check(tjp_data(PAGE)['city'] === 'Town One', 'rollback changes the page city');
check(run_request(request('GET', receipt_query(FIRST))) === $published && $wpdb->attempts === 2, 'old receipt stays readable after rollback');
expect_error(run_request(request('POST', write_body(THIRD, FIRST, 'Town Two', 'Other town'))), 'bridge_profile_revision_conflict', 409);

$wpdb = new CityTestDatabase();
$wpdb->changeOnWrite = function () { $GLOBALS['wpdb']->baseline = '{"city":"Concurrent Town"}'; };
expect_error(run_request(request('POST', $first)), 'bridge_profile_revision_conflict', 409);
check($wpdb->optionsData === array() && tjp_data(PAGE)['city'] === 'Concurrent Town', 'first write preserves a changed baseline');

$wpdb = new CityTestDatabase();
$wpdb->baseline = '{"city":"","bio":"Existing public biography"}';
check(is_array(run_request(request('POST', write_body(FIRST, null, null, 'Town Two')))), 'publish on an empty city');
$empty = run_request(request('POST', write_body(SECOND, FIRST, 'Town Two', null)));
check(is_array($empty) && $empty['value'] === null && tjp_data(PAGE)['city'] === null, 'rollback restores no city');

$wpdb = new CityTestDatabase();
$GLOBALS['post_status'] = 'draft';
expect_error(run_request(request('POST', $first)), 'bridge_profile_binding_invalid', 403);
check($wpdb->attempts === 0, 'draft page is outside the publication scope');
echo "OK\n";
