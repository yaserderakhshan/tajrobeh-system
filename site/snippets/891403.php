add_filter('render_block_core/post-content', static function ($html) {
    if (!is_singular('tj_person') || is_admin() || is_preview() || is_feed() || (defined('REST_REQUEST') && REST_REQUEST) || !is_string($html)) return $html;
    $block = '<details class="tjp-call rv">';
    $link = 'رزرو جلسهٔ معارفه</a>';
    if (substr_count($html, $block) !== 1 || substr_count($html, 'id="fluentform_7"') !== 1 || substr_count($html, 'id="book"') !== 1 || strpos($html, 'tj-call-request') !== false) return $html;
    $button = '<a href="#tj-call-request" class="tj-call-link">درخواست تماس بدون تلگرام</a>';
    $html = str_replace($block, '<details class="tjp-call rv" id="tj-call-request" style="scroll-margin-top:100px">', $html);
    if (substr_count($html, $link) === 1) $html = str_replace($link, $link.'<a class="btn btn-ghost tj-call-link" href="#tj-call-request">درخواست تماس بدون تلگرام</a>', $html);
    $intro = 'جلسه‌ای کوتاه و رایگان برای آشنایی و سنجیدن تناسب این همکاری.';
    if (substr_count($html, $intro) === 1) $html = str_replace($intro, $intro.'<br>'.$button, $html);
    return $html;
}, 40);
add_action('wp_footer', static function () {
    if (!is_singular('tj_person') || is_preview()) return;
    echo '<script id="tj-call-open">(function(){function show(){var d=document.getElementById("tj-call-request");if(!d||location.hash!=="#tj-call-request")return;d.open=true;d.scrollIntoView({block:"start"});}window.addEventListener("hashchange",show);document.querySelectorAll("a.tj-call-link").forEach(function(a){a.addEventListener("click",function(){var d=document.getElementById("tj-call-request");if(d)d.open=true;});});show();})();</script>';
}, 30);
add_action('wp_head', static function () {
    if (!is_singular('tj_person') || is_preview()) return;
    echo '<style id="tj-profile-critical-10" media="(max-width:700px)">
html body .tj2.tjp:has(>.tjp-hero){display:flex;flex-direction:column}
html body .tj2.tjp>.tjp-hero{order:-2;padding-block:14px 18px!important}
html body .tj2 .tjp-hero .wrap{display:grid!important;grid-template-columns:84px minmax(0,1fr)!important;column-gap:14px!important;row-gap:0!important;align-items:center}
html body .tj2 .tjp-hero .copy{display:contents!important}
html body .tj2 .tjp-hero .copy>*{grid-column:1/-1;text-align:start}
html body .tj2 .tjp-crumb{grid-row:1;justify-content:flex-start!important;margin-bottom:12px!important;font-size:12px!important}
html body .tj2 .tjp-hero .tjp-portrait{grid-column:1!important;grid-row:2/span 3;order:0!important;width:84px!important;max-width:84px!important;margin:0!important;align-self:start}
html body .tj2 .tjp-hero .tjp-portrait::before,html body .tj2 .tjp-hero .tjp-portrait::after,html body .tj2 .tjp-hero .tjp-dots,html body .tj2 .tjp-hero .tjp-listen{display:none!important}
html body .tj2 .tjp-hero:not(.tjp-nopic) .tjp-roles{grid-column:2;grid-row:2;justify-content:flex-start!important;flex-wrap:nowrap;overflow:hidden;gap:5px}
html body .tj2 .tjp-hero:not(.tjp-nopic) h1{grid-column:2;grid-row:3}
html body .tj2 .tjp-hero:not(.tjp-nopic) .tjp-title{grid-column:2;grid-row:4}
html body .tj2 .tjp-roles{justify-content:flex-start!important}
html body .tj2 .tjp-role{font-size:11px!important;padding:2px 9px!important;white-space:nowrap}
html body .tj2 .tjp-roles .tjp-role:nth-child(n+3){display:none}
html body .tj2 .tjp-hero h1{font-size:24px!important;line-height:1.45!important;margin:4px 0 0!important}
html body .tj2 .tjp-title{font-size:13.5px!important;line-height:1.75!important;margin:0!important;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
html body .tj2 .tjp-facts{justify-content:flex-start!important;flex-wrap:nowrap!important;overflow-x:auto;margin:14px -16px 0!important;padding-inline:16px;scrollbar-width:none;gap:6px!important}
html body .tj2 .tjp-facts li{flex:none;font-size:12.5px!important;padding:4px 11px!important}
html body .tj2 .tjp-quote{order:3;text-align:start!important;padding:0 12px 0 0!important;margin:14px 0 0!important;border-inline-start:3px solid var(--acc,#c83f49);font-size:15px!important;line-height:1.95!important}
html body .tj2 .tjp-quote::before{display:none!important}
html body .tj2 .tjp-badges{justify-content:flex-start!important;margin-top:10px}
html body .tj2 .tjp-hero .ctas{margin-top:14px!important;display:grid!important;grid-template-columns:minmax(0,1fr) auto;gap:8px!important}
html body .tj2 .tjp-hero .ctas .btn{min-height:46px;font-size:14.5px!important;padding:8px 14px!important}
html body .tj2 .tjp-hero .ctas:has(.tj-call-link){grid-template-columns:minmax(0,1fr) minmax(0,1fr)!important}
html body .tj2 .tjp-hero .ctas .tj-call-link{grid-column:1/-1;grid-row:2}
</style>';
}, 40);