<?php

namespace Database\Seeders;

use App\Services\QuestionBank;
use Illuminate\Database\Seeder;

class DatabaseSeeder extends Seeder
{
    public function run(QuestionBank $bank): void
    {
        $bank->import(base_path('content/bank.json'));
    }
}
