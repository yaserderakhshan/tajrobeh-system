add_filter('wpseo_sitemap_entry', static function ($url) {
    if (is_array($url) && ($url['loc'] ?? '') === 'https://tajrobeh.life/ebis-playlist/talk/') return false;
    return $url;
}, 20);
add_filter('wpseo_title', static function ($title) {
    if (is_tag() && get_queried_object_id() === 30 && !is_paged() && $title === 'بایگانی‌های روانکاوی - مرکز تجربه زندگی') return 'مقالات مرتبط با روانکاوی در مجلهٔ تجربه - مرکز تجربه زندگی';
    return $title;
}, 30);
add_action('wp_footer', static function () {
    if (!is_page(287) || is_admin() || is_preview() || is_feed()) return;
    echo '<nav aria-label="موضوعات مجله" style="padding:1rem;text-align:center" dir="rtl"><a href="/categories/">مرور همهٔ موضوعات مجلهٔ تجربه</a></nav>';
}, 5);