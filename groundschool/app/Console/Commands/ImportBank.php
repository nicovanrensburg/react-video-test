<?php

namespace App\Console\Commands;

use App\Services\QuestionBank;
use Illuminate\Console\Command;

class ImportBank extends Command
{
    protected $signature = 'bank:import {path? : A compiled bank.json}';

    protected $description = 'Load the cards, citations and questions from content/bank.json into the database';

    public function handle(QuestionBank $bank): int
    {
        $n = $bank->import($this->argument('path') ?? base_path('content/bank.json'));
        $this->info("Imported {$n['areas']} subjects, {$n['cards']} cards and {$n['questions']} questions.");

        return self::SUCCESS;
    }
}
