-- Swap choice place references cascade on delete, so deleting a house (or place) cleans up choices.
ALTER TABLE "swap_choice" DROP CONSTRAINT "swap_choice_place_id_fkey";
ALTER TABLE "swap_choice" ADD CONSTRAINT "swap_choice_place_id_fkey" FOREIGN KEY ("place_id") REFERENCES "place"("id") ON DELETE CASCADE ON UPDATE CASCADE;
