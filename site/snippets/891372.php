add_filter('render_block_core/post-content', static function ($html) {
    if (!is_singular('tj_person') || is_admin() || is_preview() || is_feed() || (defined('REST_REQUEST') && REST_REQUEST)) return $html;
    $marker = '<section class="tjp-teamband">';
    if (!is_string($html) || substr_count($html, $marker) !== 1 || strpos($html,'tj-profile-guide') !== false) return $html;
    if (strpos($html, 'id="book"') !== false) {
        $links = '<a href="/mag/first-therapy-session/">جلسهٔ اول چگونه می‌گذرد؟</a> · <a href="/mag/why-therapy-costs/">هزینه و تعداد جلسات</a> · <a href="#book">معارفه با این درمانگر</a>';
        $label = 'پیش از انتخاب درمانگر';
    } elseif (strpos($html, 'id="supervision"') !== false) {
        $links = '<a href="/therapy/supervision/">آشنایی با سوپرویژن فردی و گروهی</a> · <a href="/school/">دوره‌های مدرسهٔ تجربه</a>';
        $label = 'مسیر آموزش بالینی';
    } else return $html;
    $guide = '<nav class="wrap tj-profile-guide" aria-label="'.$label.'" style="padding-block:1.25rem;line-height:2.2;overflow-wrap:anywhere"><strong>'.$label.'</strong><br>'.$links.'</nav>';
    return str_replace($marker, $guide.$marker, $html);
}, 30);