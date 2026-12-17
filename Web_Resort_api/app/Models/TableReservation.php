<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class TableReservation extends Model
{
    protected $fillable = [
        'branch_id',
        'user_id',
        'restaurant_table_id',
        'reserved_at',
        'guests',
        'guest_name',
        'guest_email',
        'guest_phone',
        'status',
        'note',
    ];

    protected $casts = ['reserved_at' => 'datetime'];

    public function user() { return $this->belongsTo(User::class); }
    public function table() { return $this->belongsTo(RestaurantTable::class, 'restaurant_table_id'); }
    public function branch() { return $this->belongsTo(Branch::class); }
}
