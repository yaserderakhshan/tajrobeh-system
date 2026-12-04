<?php
const DAY_IN_SECONDS = 86400;
$cache = null;
$backup = null;
$writeCache = true;
$writeBackup = true;
function add_action($name, $handler) {}
function set_transient($key, $value, $ttl) {
    global $cache, $writeCache;
    if ($writeCache) { $cache = $value; }
}
function get_transient($key) { return $GLOBALS['cache']; }
function update_option($key, $value, $autoload) {
    global $backup, $writeBackup;
    if ($writeBackup) { $backup = $value; }
}
function get_option($key) { return $GLOBALS['backup']; }
class WP_REST_Response {
    public function __construct(public array $body, public int $status) {}
}
eval(file_get_contents(__DIR__ . '/../../snippets/505131.php'));

function pushRoster($marker) {
    return tj_gtw_thers_push(new class($marker) {
        public function __construct(private string $marker) {}
        public function get_json_params() { return ['list' => [['display' => $this->marker]]]; }
    });
}
function expectResponse($response, $status, $body) {
    if ($response->status !== $status || $response->body !== $body) {
        throw new RuntimeException('Unexpected roster push response');
    }
}
expectResponse(pushRoster('fixture one'), 200, ['ok' => true, 'n' => 1]);
$writeCache = false;
expectResponse(pushRoster('fixture two'), 503, ['ok' => false, 'error' => 'cache_not_confirmed']);
$writeCache = true;
expectResponse(pushRoster('fixture two'), 200, ['ok' => true, 'n' => 1]);
$writeBackup = false;
expectResponse(pushRoster('fixture three'), 503, ['ok' => false, 'error' => 'cache_not_confirmed']);
$writeBackup = true;
expectResponse(pushRoster('fixture three'), 200, ['ok' => true, 'n' => 1]);
echo "Roster push confirms both stored copies, detects failed writes and accepts recovery.\n";
