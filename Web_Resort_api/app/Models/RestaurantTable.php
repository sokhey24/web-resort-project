<?php

namespace App\Models;

use App\Traits\BelongsToBranch;
use Illuminate\Database\Eloquent\Model;

class RestaurantTable extends Model
{
    use BelongsToBranch;
    protected $fillable = ['resort_id', 'branch_id', 'table_number', 'capacity', 'location', 'status'];

    /** The resort this table belongs to (restaurant_tables.resort_id → resorts.id) */
    public function resort()       {
         return $this->belongsTo(Resort::class); 
        }

    public function branch()       { 
        return $this->belongsTo(Branch::class); 
    }

    public function reservations() { 
        return $this->hasMany(TableReservation::class, 'restaurant_table_id'); 
    }
    public function foodOrders()   { 
        return $this->hasMany(FoodOrder::class, 'restaurant_table_id'); 
    }
}
