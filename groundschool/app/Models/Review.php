<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Review extends Model
{
    /** Swiped left: "I understand". */
    public const KNOWN = 'known';

    /** Swiped right: "I need to learn more". */
    public const MORE = 'more';

    public $timestamps = false;

    protected $guarded = [];

    protected $casts = ['reviewed_at' => 'integer'];
}
