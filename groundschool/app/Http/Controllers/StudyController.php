<?php

namespace App\Http\Controllers;

use App\Models\Attempt;
use App\Models\Learner;
use App\Models\Question;
use App\Models\Review;
use App\Services\QuestionBank;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Validation\Rule;

class StudyController extends Controller
{
    public function bank(Request $request, QuestionBank $bank): Response
    {
        $json = $bank->json();
        $response = response($json, 200, ['Content-Type' => 'application/json'])->setEtag(md5($json));
        $response->isNotModified($request);

        return $response;
    }

    public function state(Request $request): JsonResponse
    {
        $learner = $this->learner($request);

        return response()->json([
            'reviews' => (object) $learner->reviews->mapWithKeys(
                fn (Review $r) => [$r->card_id => ['status' => $r->status, 'at' => $r->reviewed_at]]
            )->all(),
            'attempts' => $learner->attempts()->orderBy('finished_at')->get()->map(fn (Attempt $a) => $this->summary($a)),
        ]);
    }

    /** Record swipes. An older swipe never replaces a newer one, so a phone can sync late. */
    public function reviews(Request $request): JsonResponse
    {
        $data = $request->validate([
            'reviews' => ['required', 'array', 'max:1000'],
            'reviews.*.card' => ['required', 'string', 'max:10'],
            'reviews.*.status' => ['required', Rule::in([Review::KNOWN, Review::MORE])],
            'reviews.*.at' => ['required', 'integer', 'min:0'],
        ]);

        $learner = $this->learner($request);
        $stored = $learner->reviews()->pluck('reviewed_at', 'card_id');
        $newest = collect($data['reviews'])->sortBy('at')->keyBy('card')
            ->filter(fn (array $r) => $r['at'] > ($stored[$r['card']] ?? -1));

        Review::upsert($newest->map(fn (array $r) => [
            'learner_id' => $learner->id, 'card_id' => $r['card'], 'status' => $r['status'], 'reviewed_at' => $r['at'],
        ])->values()->all(), ['learner_id', 'card_id'], ['status', 'reviewed_at']);

        return response()->json(['saved' => $newest->count()]);
    }

    /** Record a finished test. The server marks it against the bank rather than trusting a score from the browser. */
    public function attempts(Request $request): JsonResponse
    {
        $data = $request->validate([
            'id' => ['required', 'uuid'],
            'mode' => ['required', Rule::in(['test', 'practice'])],
            'seconds' => ['required', 'integer', 'min:0', 'max:86400'],
            'at' => ['required', 'integer', 'min:0'],
            'answers' => ['required', 'array', 'min:1', 'max:100'],
            'answers.*.question' => ['required', 'string', 'distinct', 'exists:questions,id'],
            'answers.*.answer' => ['present', 'nullable', 'string', 'max:500'],
        ]);

        $correct = Question::whereIn('id', array_column($data['answers'], 'question'))->pluck('correct', 'id');
        $score = count(array_filter($data['answers'], fn (array $a) => $a['answer'] === $correct[$a['question']]));

        // Sending the same test twice is harmless; an id that belongs to someone else is refused.
        $learner = $this->learner($request);
        $attempt = Attempt::firstOrCreate(['id' => $data['id']], [
            'learner_id' => $learner->id, 'mode' => $data['mode'], 'total' => count($data['answers']), 'correct' => $score,
            'seconds' => $data['seconds'], 'finished_at' => $data['at'], 'answers' => $data['answers'],
        ]);
        abort_unless($attempt->learner_id === $learner->id, 409);

        return response()->json($this->summary($attempt), $attempt->wasRecentlyCreated ? 201 : 200);
    }

    /** Erase this learner's progress. */
    public function reset(Request $request): Response
    {
        $this->learner($request)->reviews()->delete();
        $this->learner($request)->attempts()->delete();

        return response()->noContent();
    }

    private function learner(Request $request): Learner
    {
        return $request->attributes->get('learner');
    }

    private function summary(Attempt $a): array
    {
        return ['id' => $a->id, 'mode' => $a->mode, 'total' => $a->total, 'correct' => $a->correct, 'seconds' => $a->seconds, 'at' => $a->finished_at];
    }
}
