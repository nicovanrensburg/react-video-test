@php($v = fn (string $path) => asset($path).'?v='.filemtime(public_path($path)))
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Ground school</title>
<meta name="claude:search" content="A phone study app for the FAA private pilot airplane knowledge test. Swipe flashcards left or right to sort what you understand from what you need to learn, then take a timed 60-question multiple choice test by swiping in four directions. Every card and answer quotes and links the FAA handbook, AIM or regulation it comes from. Styled like an aviation sectional chart.">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#dfe9c4" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#1a2418" media="(prefers-color-scheme: dark)">
<!-- server:start -->
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Ground school">
<link rel="manifest" href="{{ asset('manifest.webmanifest') }}">
<link rel="icon" href="{{ asset('icon.svg') }}" type="image/svg+xml">
<link rel="apple-touch-icon" href="{{ asset('icon-180.png') }}">
<!-- server:end -->
<link rel="stylesheet" href="{{ $v('css/app.css') }}">
</head>
<body>
<main id="app" tabindex="-1"><p class="loading">Loading the cards and FAA citations…</p></main>
<dialog id="sheet" aria-labelledby="sheet-title"></dialog>
<div id="toast" role="status"></div>
<noscript>This app needs JavaScript.</noscript>
<!-- server:start -->
<script>window.GROUND_SCHOOL = { bank: '/api/bank', api: '/api', worker: '/sw.js' }</script>
<!-- server:end -->
<script src="{{ $v('js/app.js') }}"></script>
</body>
</html>
