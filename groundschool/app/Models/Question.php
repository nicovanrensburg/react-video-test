<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Question extends Model
{
    public $timestamps = false;

    public $incrementing = false;

    protected $keyType = 'string';

    protected $guarded = [];

    protected $casts = ['wrong' => 'array', 'source' => 'integer'];

    public function card(): BelongsTo
    {
        return $this->belongsTo(Card::class);
    }
}
