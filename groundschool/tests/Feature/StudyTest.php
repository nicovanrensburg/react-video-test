<?php

namespace Tests\Feature;

use App\Models\Attempt;
use App\Models\Card;
use App\Models\Learner;
use App\Models\Question;
use App\Models\Review;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Tests\TestCase;

class StudyTest extends TestCase
{
    use RefreshDatabase;

    protected $seed = true;

    private function browser(?Learner $learner = null): static
    {
        return $this->withCredentials()->withCookie('learner', ($learner ?? Learner::create())->id);
    }

    public function test_the_app_opens(): void
    {
        $this->get('/')->assertOk()->assertSee('Ground school');
    }

    public function test_the_api_serves_exactly_the_checked_bank(): void
    {
        $file = json_decode(file_get_contents(base_path('content/bank.json')), true);

        $response = $this->get('/api/bank')->assertOk();

        $this->assertSame($file, $response->json());
        $this->get('/api/bank', ['If-None-Match' => $response->headers->get('ETag')])->assertStatus(304);
    }

    public function test_a_new_browser_gets_its_own_learner(): void
    {
        $this->getJson('/api/state')->assertOk()->assertCookie('learner')->assertExactJson(['reviews' => [], 'attempts' => []]);
        $this->assertSame(1, Learner::count());
    }

    public function test_swipes_are_saved_and_the_newest_wins(): void
    {
        $learner = Learner::create();
        $card = Card::first()->id;
        $send = fn (string $status, int $at) => $this->browser($learner)
            ->postJson('/api/reviews', ['reviews' => [['card' => $card, 'status' => $status, 'at' => $at]]])->assertOk();

        $send(Review::MORE, 2000);
        $send(Review::KNOWN, 1000); // arrives late
        $this->assertSame(Review::MORE, $learner->reviews()->sole()->status);

        $send(Review::KNOWN, 3000);
        $this->browser($learner)->getJson('/api/state')->assertJsonPath("reviews.$card", ['status' => 'known', 'at' => 3000]);
    }

    public function test_the_server_marks_the_test(): void
    {
        [$a, $b, $c] = Question::take(3)->get();
        $body = ['id' => (string) Str::uuid(), 'mode' => 'test', 'seconds' => 90, 'at' => 5000, 'answers' => [
            ['question' => $a->id, 'answer' => $a->correct],
            ['question' => $b->id, 'answer' => $b->wrong[0]],
            ['question' => $c->id, 'answer' => null],
        ]];
        $learner = Learner::create();

        $this->browser($learner)->postJson('/api/attempts', $body)->assertCreated()->assertJson(['correct' => 1, 'total' => 3]);
        $this->browser($learner)->postJson('/api/attempts', $body)->assertOk(); // a retry is not counted twice
        $this->assertSame(1, Attempt::count());

        $this->browser()->postJson('/api/attempts', $body)->assertConflict();
    }

    public function test_bad_input_is_refused(): void
    {
        $this->browser()->postJson('/api/reviews', ['reviews' => [['card' => 'x', 'status' => 'maybe', 'at' => 1]]])->assertUnprocessable();
        $this->browser()->postJson('/api/attempts', ['id' => (string) Str::uuid(), 'mode' => 'test', 'seconds' => 1, 'at' => 1,
            'answers' => [['question' => 'nope', 'answer' => 'x']]])->assertUnprocessable();
    }

    public function test_learners_cannot_see_or_erase_each_other(): void
    {
        [$mine, $other] = [Learner::create(), Learner::create()];
        $other->reviews()->create(['card_id' => Card::first()->id, 'status' => Review::MORE, 'reviewed_at' => 1]);

        $this->browser($mine)->getJson('/api/state')->assertJsonPath('reviews', []);
        $this->browser($mine)->deleteJson('/api/state')->assertNoContent();
        $this->assertSame(1, $other->reviews()->count());
    }

    public function test_progress_survives_a_new_import(): void
    {
        $learner = Learner::create();
        $learner->reviews()->create(['card_id' => Card::first()->id, 'status' => Review::KNOWN, 'reviewed_at' => 1]);

        $this->artisan('bank:import')->assertSuccessful();

        $this->assertSame(1, $learner->reviews()->count());
    }
}
