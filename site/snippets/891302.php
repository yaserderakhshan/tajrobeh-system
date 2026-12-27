if (is_admin() && !wp_doing_ajax() && !wp_doing_cron()) {
    add_action('wp_dashboard_setup', static function () {
        if (!current_user_can('manage_options')) { return; }
        wp_add_dashboard_widget('tajrobeh_wp_ops_100', 'تجربه | وضعیت کرون و پشتیبان‌گیری · WP Ops 1.0.1', static function () {
            if (!current_user_can('manage_options')) { return; }
            $now = time();
            $q = get_option('tj_lead_q', null);
            $flag = get_option('tj_lead_pending', null);
            $count = is_array($q) ? (string) count($q) : 'unknown';
            $state = in_array($flag, array('1','0'), true) ? $flag : 'unknown';
            echo '<p dir="ltr">' . esc_html('Lead queue: ' . $count . ' | pending flag: ' . $state) . '</p>';
            unset($q);
            $late = 0;
            $rows = array();
            foreach ((array) _get_cron_array() as $at => $hooks) {
                foreach ($hooks as $hook => $jobs) {
                    $age = $now - (int) $at;
                    if ($age >= 300) { $late += count($jobs); }
                    if ($age >= 300 || in_array($hook, array('updraft_backup','updraft_backup_database','action_scheduler_run_queue','tj_lead_retry'), true)) {
                        $name = preg_match('/^[a-zA-Z_]{1,70}$/D', $hook) ? $hook : 'other';
                        $rows[] = $name . ' | ' . count($jobs) . ' | ' . wp_date('Y-m-d H:i', (int) $at);
                    }
                }
            }
            echo '<p>مبنا ۶ دی ۱۴۰۵ · وردپرس 7.2 · هشت ارتقای معوق · تأخیر بکاپ در شروع ۳۲ ساعت</p>';
            echo '<p>' . esc_html(wp_date('Y-m-d H:i', $now) . ' | DISABLE_WP_CRON = ' . ((defined('DISABLE_WP_CRON') && DISABLE_WP_CRON) ? 'true' : 'false')) . '</p>';
            echo '<p>بیش از پنج دقیقه تأخیر · ' . (int) $late . '</p>';
            echo '<p>موعد اجرای وظایف اصلی و موارد عقب‌افتاده به وقت سایت، بدون آرگومان. اجرای موفق باید جداگانه تأیید شود.</p>';
            foreach (array_slice($rows, 0, 60) as $row) { echo '<div dir="ltr">' . esc_html($row) . '</div>'; }
        });
    });
}