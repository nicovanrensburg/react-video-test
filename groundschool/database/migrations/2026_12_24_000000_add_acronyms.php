<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Acronym cards only: what the acronym is for, whose it is, and what each letter stands for. JSON, as in bank.json.
        Schema::table('cards', fn (Blueprint $table) => $table->text('recall')->nullable());
        // Which of the card's quotes backs the answer, where the bank says. Those cards can have a dozen quotes.
        Schema::table('questions', fn (Blueprint $table) => $table->unsignedSmallInteger('source')->nullable());
    }

    public function down(): void
    {
        Schema::table('cards', fn (Blueprint $table) => $table->dropColumn('recall'));
        Schema::table('questions', fn (Blueprint $table) => $table->dropColumn('source'));
    }
};
