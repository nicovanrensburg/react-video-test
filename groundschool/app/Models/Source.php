<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** A word-for-word quotation from an FAA publication or the CFR. */
class Source extends Model
{
    public $timestamps = false;

    protected $guarded = [];
}
