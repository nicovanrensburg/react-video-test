<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // The question bank. Ids are stable hashes, so progress survives a re-import.
        Schema::create('areas', function (Blueprint $table) {
            $table->string('key', 40)->primary();
            $table->unsignedSmallInteger('position');
            $table->string('name');
            $table->string('blurb');
        });

        Schema::create('cards', function (Blueprint $table) {
            $table->string('id', 10)->primary();
            $table->string('area_key', 40)->index();
            $table->unsignedSmallInteger('position');
            $table->string('acs', 20)->index();
            $table->text('acs_text');
            $table->string('title');
            $table->text('body');
        });

        Schema::create('sources', function (Blueprint $table) {
            $table->id();
            $table->string('card_id', 10)->index();
            $table->unsignedSmallInteger('position');
            $table->string('publication', 10);
            $table->string('ref');
            $table->string('title');
            $table->string('url');
            $table->text('text');
        });

        Schema::create('questions', function (Blueprint $table) {
            $table->string('id', 10)->primary();
            $table->string('card_id', 10)->index();
            $table->unsignedSmallInteger('position');
            $table->text('stem');
            $table->text('correct');
            $table->json('wrong');
            $table->text('why');
        });

        // Progress. A learner is one browser, identified by a random id in an encrypted cookie.
        Schema::create('learners', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->timestamps();
        });

        Schema::create('reviews', function (Blueprint $table) {
            $table->id();
            $table->foreignUuid('learner_id')->constrained()->cascadeOnDelete();
            $table->string('card_id', 10);
            $table->string('status', 5);
            $table->unsignedBigInteger('reviewed_at');
            $table->unique(['learner_id', 'card_id']);
        });

        Schema::create('attempts', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('learner_id')->constrained()->cascadeOnDelete();
            $table->string('mode', 10);
            $table->unsignedSmallInteger('total');
            $table->unsignedSmallInteger('correct');
            $table->unsignedInteger('seconds');
            $table->unsignedBigInteger('finished_at');
            $table->json('answers');
        });
    }

    public function down(): void
    {
        foreach (['attempts', 'reviews', 'learners', 'questions', 'sources', 'cards', 'areas'] as $table) {
            Schema::dropIfExists($table);
        }
    }
};
