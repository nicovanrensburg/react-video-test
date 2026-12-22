<?php

use App\Http\Controllers\StudyController;
use App\Http\Middleware\IdentifyLearner;
use Illuminate\Support\Facades\Route;

Route::view('/', 'app');

Route::prefix('api')->middleware('throttle:120,1')->group(function () {
    Route::get('bank', [StudyController::class, 'bank']);

    Route::middleware(IdentifyLearner::class)->group(function () {
        Route::get('state', [StudyController::class, 'state']);
        Route::post('reviews', [StudyController::class, 'reviews']);
        Route::post('attempts', [StudyController::class, 'attempts']);
        Route::delete('state', [StudyController::class, 'reset']);
    });
});
