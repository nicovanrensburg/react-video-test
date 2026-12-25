<?php

namespace App\Services;

use App\Models\Area;
use App\Models\Card;
use App\Models\Question;
use App\Models\Source;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

class QuestionBank
{
    private const CACHE_KEY = 'question-bank';

    /** Replace the stored bank with the contents of a compiled bank.json. Progress tables are left alone. */
    public function import(string $path): array
    {
        $bank = json_decode(file_get_contents($path), true, flags: JSON_THROW_ON_ERROR);

        DB::transaction(function () use ($bank) {
            foreach ([Question::class, Source::class, Card::class, Area::class] as $model) {
                $model::query()->delete();
            }

            $sources = [];
            foreach ($bank['cards'] as $card) {
                foreach ($card['sources'] as $position => $source) {
                    $sources[] = [
                        'card_id' => $card['id'], 'position' => $position, 'publication' => $source['src'],
                        'ref' => $source['ref'], 'title' => $source['title'], 'url' => $source['url'], 'text' => $source['text'],
                    ];
                }
            }

            $this->insert(Area::class, $bank['areas'], fn ($a, $i) => ['position' => $i] + $a);
            $this->insert(Card::class, $bank['cards'], fn ($c, $i) => [
                'id' => $c['id'], 'area_key' => $c['area'], 'position' => $i, 'acs' => $c['acs'],
                'acs_text' => $c['acs_text'], 'title' => $c['title'], 'body' => $c['body'],
                'recall' => isset($c['recall']) ? json_encode($c['recall'], JSON_UNESCAPED_UNICODE) : null,
            ]);
            $this->insert(Source::class, $sources, fn ($s) => $s);
            $this->insert(Question::class, $bank['questions'], fn ($q, $i) => [
                'id' => $q['id'], 'card_id' => $q['card'], 'position' => $i, 'stem' => $q['stem'],
                'correct' => $q['correct'], 'wrong' => json_encode($q['wrong']), 'why' => $q['why'], 'source' => $q['source'] ?? null,
            ]);
        });

        Cache::forget(self::CACHE_KEY);

        return array_map('count', $bank);
    }

    /** The whole bank as JSON, in the same shape as bank.json. The browser keeps it for offline study. */
    public function json(): string
    {
        return Cache::rememberForever(self::CACHE_KEY, fn () => json_encode([
            'areas' => Area::orderBy('position')->get(['key', 'name', 'blurb']),
            'cards' => Card::with('sources')->orderBy('position')->get()->map(fn (Card $c) => [
                'id' => $c->id, 'area' => $c->area_key, 'acs' => $c->acs, 'acs_text' => $c->acs_text,
                'title' => $c->title, 'body' => $c->body,
                'sources' => $c->sources->map(fn (Source $s) => [
                    'ref' => $s->ref, 'title' => $s->title, 'url' => $s->url, 'src' => $s->publication, 'text' => $s->text,
                ]),
            ] + ($c->recall ? ['recall' => $c->recall] : [])),
            'questions' => Question::orderBy('position')->get()->map(fn (Question $q) => [
                'id' => $q->id, 'card' => $q->card_id, 'stem' => $q->stem, 'correct' => $q->correct,
                'wrong' => $q->wrong, 'why' => $q->why,
            ] + ($q->source === null ? [] : ['source' => $q->source])),
        ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR));
    }

    private function insert(string $model, array $rows, callable $map): void
    {
        foreach (array_chunk(array_map($map, $rows, array_keys($rows)), 50) as $chunk) {
            $model::insert($chunk);
        }
    }
}
