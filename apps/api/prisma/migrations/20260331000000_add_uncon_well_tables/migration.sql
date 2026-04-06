-- CreateTable: uncon_well
-- Replicates: xternal_kepler_sdb_enrichment_db.uncon_well_header_gold.uncon_well
CREATE TABLE "uncon_well" (
    "well_guid" UUID NOT NULL,
    "well_uwi" VARCHAR(50),
    "well_name" TEXT,
    "well_type" VARCHAR(50),
    "well_status" VARCHAR(50),
    "well_ref_elev" DECIMAL(12,4),
    "well_ref_elev_unit" VARCHAR(10),
    "well_ref_elev_type" VARCHAR(10),
    "well_content" VARCHAR(50),
    "well_classification" VARCHAR(50),
    "water_depth" DECIMAL(12,4),
    "water_depth_unit" VARCHAR(10),
    "surface_latitude" DECIMAL(15,9),
    "surface_longitude" DECIMAL(15,9),
    "spud_date" DATE,
    "rig_release_date" DATE,
    "producing_status" VARCHAR(50),
    "latest_producing_date" TIMESTAMPTZ,
    "completion_date" DATE,
    "political_province" VARCHAR(100),
    "plugged_abandoned_date" DATE,
    "offshore" VARCHAR(5),
    "operator_name" TEXT,
    "mudline_elev" DECIMAL(12,4),
    "mudline_elev_unit" VARCHAR(10),
    "id_well" TEXT,
    "ground_elev" DECIMAL(12,4),
    "ground_elev_unit" VARCHAR(10),
    "first_production_date" DATE,
    "field_name" VARCHAR(100),
    "datum" TEXT,
    "country_name" VARCHAR(100),
    "county_name" VARCHAR(100),
    "xom_operated_flag" BOOLEAN,
    "is_exploration" BOOLEAN,
    "data_source" TEXT,
    "origin_source" VARCHAR(50),
    "basin_name" VARCHAR(200),
    "surface_x_coordinate" DECIMAL(15,9),
    "surface_y_coordinate" DECIMAL(15,9),
    "surface_latitude_dms" VARCHAR(50),
    "surface_longitude_dms" VARCHAR(50),
    "surface_legal_location" TEXT,
    "geologic_area" VARCHAR(200),
    "well_pad_name" VARCHAR(200),
    "development_approach" VARCHAR(50),
    "source_unique_id" VARCHAR(50),

    CONSTRAINT "uncon_well_pkey" PRIMARY KEY ("well_guid")
);

-- CreateTable: uncon_wellbore
-- Replicates: xternal_kepler_sdb_enrichment_db.uncon_well_header_gold.uncon_wellbore
CREATE TABLE "uncon_wellbore" (
    "wellbore_guid" UUID NOT NULL,
    "wellbore_uwi" VARCHAR(50),
    "wellbore_name" VARCHAR(200),
    "wellbore_ref_elev" DECIMAL(12,4),
    "wellbore_ref_elev_unit" VARCHAR(10),
    "wellbore_ref_elev_type" VARCHAR(10),
    "bottom_latitude" DECIMAL(15,9),
    "bottom_longitude" DECIMAL(15,9),
    "datum" TEXT,
    "country_name" VARCHAR(100),
    "well_guid" UUID,
    "well_uwi" VARCHAR(50),
    "well_ref_elev" DECIMAL(12,4),
    "well_ref_elev_unit" VARCHAR(10),
    "well_ref_elev_type" VARCHAR(10),
    "true_vertical_depth" DECIMAL(12,4),
    "true_vertical_depth_unit" VARCHAR(10),
    "total_depth" DECIMAL(12,4),
    "total_depth_unit" VARCHAR(10),
    "profile_type" VARCHAR(50),
    "wellbore_count" DECIMAL(10,5),
    "id_wellbore" TEXT,
    "id_well" TEXT,
    "data_source" TEXT,
    "origin_source" VARCHAR(50),
    "development_approach" VARCHAR(50),
    "bottom_perforation_depth" DECIMAL(12,4),
    "top_perforation_depth" DECIMAL(12,4),
    "plug_back_depth" DECIMAL(12,4),
    "side_track_count" DECIMAL(10,5),
    "side_track_flag" VARCHAR(5),
    "source_unique_id" VARCHAR(50),
    "parent_unique_id" VARCHAR(50),

    CONSTRAINT "uncon_wellbore_pkey" PRIMARY KEY ("wellbore_guid")
);

-- CreateIndex
CREATE INDEX "uncon_well_well_uwi_idx" ON "uncon_well"("well_uwi");

-- CreateIndex
CREATE INDEX "uncon_well_well_name_idx" ON "uncon_well"("well_name");

-- CreateIndex
CREATE INDEX "uncon_well_well_status_idx" ON "uncon_well"("well_status");

-- CreateIndex
CREATE INDEX "uncon_well_basin_name_idx" ON "uncon_well"("basin_name");

-- CreateIndex
CREATE INDEX "uncon_well_country_name_idx" ON "uncon_well"("country_name");

-- CreateIndex
CREATE INDEX "uncon_well_operator_name_idx" ON "uncon_well"("operator_name");

-- CreateIndex
CREATE INDEX "uncon_well_field_name_idx" ON "uncon_well"("field_name");

-- CreateIndex
CREATE INDEX "uncon_wellbore_wellbore_uwi_idx" ON "uncon_wellbore"("wellbore_uwi");

-- CreateIndex
CREATE INDEX "uncon_wellbore_well_guid_idx" ON "uncon_wellbore"("well_guid");

-- CreateIndex
CREATE INDEX "uncon_wellbore_well_uwi_idx" ON "uncon_wellbore"("well_uwi");

-- CreateIndex
CREATE INDEX "uncon_wellbore_profile_type_idx" ON "uncon_wellbore"("profile_type");

-- CreateIndex
CREATE INDEX "uncon_wellbore_country_name_idx" ON "uncon_wellbore"("country_name");

-- AddForeignKey
ALTER TABLE "uncon_wellbore" ADD CONSTRAINT "uncon_wellbore_well_guid_fkey" FOREIGN KEY ("well_guid") REFERENCES "uncon_well"("well_guid") ON DELETE SET NULL ON UPDATE CASCADE;
