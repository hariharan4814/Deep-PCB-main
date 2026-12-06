from django.db import migrations


class Migration(migrations.Migration):
    dependencies = [("inspections", "0001_initial")]
    operations = [
        migrations.RunSQL(
            "CREATE TRIGGER immutable_detection BEFORE UPDATE ON inspections_detection BEGIN SELECT RAISE(ABORT, 'Original predictions are immutable'); END;",
            "DROP TRIGGER immutable_detection;"),
        migrations.RunSQL(
            "CREATE TRIGGER immutable_review BEFORE UPDATE OF detection_id, decision, corrected_class_id, corrected_class_name, comment, reviewer_name, created_at ON inspections_review BEGIN SELECT RAISE(ABORT, 'Reviews are append-only'); END;",
            "DROP TRIGGER immutable_review;"),
    ]
