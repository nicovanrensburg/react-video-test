<?php

namespace App\Http\Middleware;

use App\Models\Learner;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cookie;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Response;

/** Finds or creates the learner for this browser. No account, name or email is needed. */
class IdentifyLearner
{
    private const COOKIE = 'learner';

    private const FIVE_YEARS = 60 * 24 * 365 * 5;

    public function handle(Request $request, Closure $next): Response
    {
        $id = $request->cookie(self::COOKIE);
        $learner = (is_string($id) && Str::isUuid($id) ? Learner::find($id) : null) ?? Learner::create();

        $request->attributes->set('learner', $learner);
        Cookie::queue(self::COOKIE, $learner->id, self::FIVE_YEARS);

        return $next($request);
    }
}
