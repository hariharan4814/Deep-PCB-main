"""Checks for comparison logic. These do not verify trained-model quality."""
import unittest
from diagnose import compare_to_labels, overlap, source_classes


class DiagnosticChecks(unittest.TestCase):
    def setUp(self):
        self.open = {"class_id":0,"class_name":"open","bbox_xyxy":[10,20,30,40]}
        self.short = {"class_id":1,"class_name":"short","bbox_xyxy":[60,70,90,100]}

    def test_xyxy_overlap(self):
        self.assertEqual(overlap([10,20,30,40],[10,20,30,40]),1)
        self.assertEqual(overlap([10,20,30,40],[40,50,60,70]),0)

    def test_order_does_not_affect_matches(self):
        result = compare_to_labels([self.short,self.open],[self.open,self.short])
        self.assertEqual(result["matched_correct_class"],2)

    def test_wrong_class_has_overlap_but_no_correct_match(self):
        wrong = {**self.open,"class_id":1,"class_name":"short"}
        result = compare_to_labels([wrong],[self.open])
        self.assertEqual(result["matched_correct_class"],0)
        self.assertEqual(result["best_overlap_per_label_ignoring_class"][0]["best_iou_any_class"],1)

    def test_duplicate_predictions_cannot_match_one_label_twice(self):
        result = compare_to_labels([self.open,self.open],[self.open])
        self.assertEqual(result["matched_correct_class"],1)
        self.assertEqual(result["unmatched_predictions"],1)

    def test_source_ids_are_shifted_once(self):
        self.assertEqual(source_classes(),{0:"open",1:"short",2:"mousebite",3:"spur",4:"copper",5:"pin-hole"})


if __name__ == "__main__":
    unittest.main()
