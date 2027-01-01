add_filter('render_block_core/post-terms', static function ($html) {
    if (is_admin() || !(is_singular('post') || is_category() || is_tag()) || is_preview() || is_feed() || (defined('REST_REQUEST') && REST_REQUEST)) {
        return $html;
    }
    if (!is_string($html) || strpos($html, '/mag/category/ganjineh/ganj-') === false) {
        return $html;
    }
    $guides = array(
        'lacan' => '/mag/learn-lacan/',
        'freud' => '/mag/learn-freud-where-to-start/',
        'analytic' => '/mag/psychoanalytic-approaches/',
        'school' => '/mag/learn-psychoanalytic-psychotherapy/',
        'abroad' => '/persian-therapy/',
        'adhd' => '/mag/adhd/',
        'b2b' => '/mag/employee-mental-health-program/'
    );
    foreach ($guides as $slug => $path) {
        $from = 'href="https://tajrobeh.life/mag/category/ganjineh/ganj-' . $slug . '/"';
        $html = str_replace($from, 'href="' . esc_url(home_url($path)) . '"', $html);
    }
    return $html;
}, 20);