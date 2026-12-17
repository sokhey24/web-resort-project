<?php

namespace App\Http\Controllers\Api\Restaurant;

use App\Http\Controllers\Controller;
use App\Models\TableReservation;
use App\Services\BranchAccessService;
use App\Services\ResortAccessService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Schema;
class TableReservationController extends Controller
{
    public function __construct(
        protected BranchAccessService $branchAccess,
        protected ResortAccessService $resortAccess,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $query = TableReservation::query()
            ->with(['table:id,table_number,capacity,branch_id', 'user:id,name,email,phone', 'branch:id,name']);

        if ($request->user()->isGuestAccount()) {
            // Guests only ever see their own reservations.
            $query->where('user_id', $request->user()->id);
        } elseif (Schema::hasColumn('table_reservations', 'branch_id')) {
            $this->branchAccess->applyBranchColumnScope(
                $query,
                $request->user(),
                'branch_id',
                $request->input('branch_id')
            );
        }

        $rows = $query->orderByDesc('reserved_at')->get();

        return response()->json($rows);
    }

    public function show(Request $request, TableReservation $tableReservation): JsonResponse
    {
        $this->assertAccessible($request, $tableReservation);

        return response()->json($tableReservation->load(['table', 'user', 'branch']));
    }

    public function store(Request $request): JsonResponse
    {
        $user = $request->user();
        $validated = $this->validatedPayload($request);

        if ($user->isGuestAccount()) {
            // Guests can only book for themselves and can never pre-confirm a reservation.
            $validated['user_id'] = $user->id;
            $validated['status'] = 'pending';
        } elseif (! empty($validated['branch_id'])) {
            $this->branchAccess->assertBranchAccessible($user, (int) $validated['branch_id']);
        }

        $reservation = TableReservation::create($validated);

        return response()->json($reservation->load(['table', 'user', 'branch']), 201);
    }

    public function update(Request $request, TableReservation $tableReservation): JsonResponse
    {
        $this->assertAccessible($request, $tableReservation);

        $validated = $this->validatedPayload($request, true);

        if ($request->user()->isGuestAccount()) {
            // Guests cannot reassign ownership, move branches, or change workflow status.
            unset($validated['user_id'], $validated['status'], $validated['branch_id']);
        }

        $tableReservation->update($validated);

        return response()->json($tableReservation->fresh()->load(['table', 'user', 'branch']));
    }

    public function destroy(Request $request, TableReservation $tableReservation): JsonResponse
    {
        $this->assertAccessible($request, $tableReservation);
        $tableReservation->delete();

        return response()->json(null, 204);
    }

    protected function validatedPayload(Request $request, bool $isUpdate = false): array
    {
        $sometimes = $isUpdate ? 'sometimes' : 'required';

        return $request->validate([
            'branch_id' => ($isUpdate ? 'sometimes' : 'nullable').'|exists:branches,id',
            'user_id' => 'nullable|exists:users,id',
            'restaurant_table_id' => 'nullable|exists:restaurant_tables,id',
            'reserved_at' => $sometimes.'|date',
            'guests' => $sometimes.'|integer|min:1|max:30',
            'guest_name' => $sometimes.'|string|max:150',
            'guest_email' => 'nullable|email|max:150',
            'guest_phone' => 'nullable|string|max:50',
            'status' => 'sometimes|in:pending,confirmed,seated,completed,cancelled',
            'note' => 'nullable|string|max:1000',
        ]);
    }

    protected function assertAccessible(Request $request, TableReservation $reservation): void
    {
        $user = $request->user();

        if ($user->isGuestAccount()) {
            if ((int) $reservation->user_id !== (int) $user->id) {
                abort(403, 'You cannot access this reservation.');
            }

            return;
        }

        if (! Schema::hasColumn('table_reservations', 'branch_id') || ! $reservation->branch_id) {
            // Unassigned (no-branch) reservations are visible to global admins only.
            if (! $this->branchAccess->bypassesBranchScope($user)) {
                abort(403, 'Forbidden: this reservation is not assigned to a branch.');
            }

            return;
        }

        $this->branchAccess->assertBranchAccessible($user, (int) $reservation->branch_id);
    }
}
