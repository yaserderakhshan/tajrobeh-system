<?php
// WordPress adapter fixtures: no network, no database, no users.
define('DAY_IN_SECONDS', 86400);
define('MINUTE_IN_SECONDS', 60);
function add_action(...$args) {}
function get_transient($key) { return false; }
function set_transient(...$args) {}
function update_option(...$args) {}
function get_option($key, $default = null) { return $default; }
function wp_strip_all_tags($value) { return strip_tags($value); }
function esc_url_raw($value) { return $value; }
function wp_remote_get(...$args) { global $fixture; return $fixture; }
function is_wp_error($value) { return false; }
function wp_remote_retrieve_response_code($value) { return 200; }
function wp_remote_retrieve_body($value) { return json_encode(['ok' => true, 'events' => $value]); }
function get_post($id) { return (object)['post_content' => '<script type="application/json" id="evData">{"events":[{"i":"past-fixture","d":"2000-01-01"}]}</script>']; }
function check($ok, $label) { if (!$ok) throw new Exception($label); }
eval(file_get_contents(__DIR__ . '/../../snippets/505452.php'));
foreach ([1,2,3] as $revision) {
  $fixture = [['code'=>'school-qa-reschedule-20261202','title'=>'QA fixture','dateIso'=>gmdate('Y-m-d',time()+86400),
    'time'=>$revision===1?'16:00':'17:00','mins'=>30,'revision'=>$revision,'status'=>$revision===3?'cancelled':'confirmed',
    'meetingUrl'=>'https://meeting.example/private-must-not-leak']];
  $events=tj_school_live_events();
  check($events[0]['revision']===$revision,'revision lost');
  check($events[0]['status']===$fixture[0]['status'],'status lost');
  check(!isset($events[0]['meetingUrl']),'private meeting link leaked');
  $ics=tj_school_ics_build('pub');
  check(strpos($ics,'UID:school-qa-reschedule-20261202@tajrobeh.life')!==false,'stable UID lost');
  check(strpos($ics,'SEQUENCE:'.$revision)!==false,'sequence lost');
  check((strpos($ics,'STATUS:CANCELLED')!==false)===($revision===3),'cancel tombstone lost');
  check(strpos($ics,'meeting.example')===false,'private meeting link in ICS');
}
echo "3 publisher/ICS revision fixtures passed\n";
