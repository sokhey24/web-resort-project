<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use App\Support\MediaDisk;

class WebsiteContent extends Model
{
    protected $fillable = ['section', 'key', 'value', 'image_path'];

    protected $appends = ['image_url'];

    public function getImageUrlAttribute(): ?string
    {
        return $this->image_path
            ? MediaDisk::url($this->image_path)
            : null;
    }
}
