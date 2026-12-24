<?php

namespace Tests\Unit;

use PHPUnit\Framework\TestCase;

/** Rules every card and question must meet. Quotations are checked against the FAA text by tools/compile.py. */
class BankTest extends TestCase
{
    private static array $bank;

    public static function setUpBeforeClass(): void
    {
        self::$bank = json_decode(file_get_contents(__DIR__.'/../../content/bank.json'), true);
    }

    public function test_every_card_quotes_and_links_a_government_source(): void
    {
        foreach (self::$bank['cards'] as $card) {
            $this->assertNotEmpty($card['sources'], $card['title']);
            $this->assertNotEmpty($card['acs_text'], $card['title']);
            foreach ($card['sources'] as $source) {
                $this->assertGreaterThan(10, strlen($source['text']), $card['title']);
                $this->assertNotEmpty($source['ref'], $card['title']);
                $this->assertMatchesRegularExpression('~^https://www\.(faa|ecfr)\.gov/~', $source['url'], $card['title']);
            }
        }
    }

    public function test_every_question_has_four_different_choices_and_a_cited_card(): void
    {
        $cards = array_column(self::$bank['cards'], null, 'id');
        foreach (self::$bank['questions'] as $question) {
            $this->assertArrayHasKey($question['card'], $cards, $question['stem']);
            $this->assertCount(4, array_unique([$question['correct'], ...$question['wrong']]), $question['stem']);
            if (isset($question['source']) || isset($cards[$question['card']]['recall'])) {
                $this->assertArrayHasKey($question['source'] ?? -1, $cards[$question['card']]['sources'], $question['stem']);
            }
        }
    }

    public function test_every_letter_of_an_acronym_points_at_a_quote(): void
    {
        $acronyms = array_filter(self::$bank['cards'], fn ($card) => isset($card['recall']));
        foreach (['ARROW', 'A TOMATO FLAMES', 'IMSAFE', 'PAVE'] as $title) {
            $this->assertContains($title, array_column($acronyms, 'title'));
        }
        foreach ($acronyms as $card) {
            ['by' => $by, 'use' => $use, 'letters' => $letters] = $card['recall'];
            $this->assertNotEmpty($use, $card['title']);
            $this->assertGreaterThan(1, count($letters), $card['title']);
            foreach ($letters as [$letter, $meaning, $source]) {
                $this->assertNotSame('', $letter, $card['title']);
                $this->assertNotEmpty($meaning, $card['title']);
                $this->assertArrayHasKey($source, $card['sources'], $card['title']);
            }
            // A word the FAA books do not use has to say so, and link a page that shows pilots using it.
            $this->assertSame($by === 'pilots', isset($card['recall']['seen']), $card['title']);
            if ($by === 'pilots') {
                $this->assertNotEmpty($card['recall']['seen'][0], $card['title']);
                $this->assertStringStartsWith('https://', $card['recall']['seen'][1], $card['title']);
            }
        }
    }

    public function test_ids_are_unique_and_every_subject_can_fill_its_share_of_a_test(): void
    {
        foreach (['cards', 'questions'] as $kind) {
            $ids = array_column(self::$bank[$kind], 'id');
            $this->assertSame(count($ids), count(array_unique($ids)));
        }
        $perArea = array_count_values(array_column(self::$bank['cards'], 'area'));
        foreach (self::$bank['areas'] as $area) {
            $this->assertGreaterThanOrEqual(5, $perArea[$area['key']], $area['name']);
        }
    }
}
